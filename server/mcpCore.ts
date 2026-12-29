import { ToolInputError, type ToolSpec } from '../src/embed/toolSpec.ts'

/**
 * The Model Context Protocol, and nothing else: it is handed what an assistant may ask (`McpKit`) and answers JSON-RPC
 * messages, so it can be tested without a process or a network. There are two kits: the warehouse's
 * (`mcpWarehouse.ts`) and that of any modelled twin (`mcpTwin.ts`). `mcp.ts` puts one of them on stdio.
 */
export interface McpKit {
  title: string
  /** What an assistant is told before it starts. */
  instructions: string
  tools: readonly (ToolSpec & { title: string; /** Cannot be undone. */ final?: boolean })[]
  /** Runs a tool whose name and input have not been checked yet. Throws what should be said to the model. */
  call(name: string, input: unknown): Promise<unknown>
}

/** A command that was turned down, said to the model as an error it can act on. */
export class Refusal extends Error {}

type Id = string | number | null
interface Request {
  jsonrpc?: string
  id?: Id
  method?: string
  params?: Record<string, unknown>
}
type Response = { jsonrpc: '2.0'; id: Id; result: unknown } | { jsonrpc: '2.0'; id: Id; error: { code: number; message: string } }

/** Protocol revisions this server can speak, newest first. */
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

const text = (value: unknown, isError = false) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }], ...(isError ? { isError: true } : {}) })
const said = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** `kit` may have to ask the backend what it is; one that could not be reached is asked again at the next message. */
export function serveMcp(kit: McpKit | (() => Promise<McpKit>), version = '0.0.0') {
  let ready: Promise<McpKit> | null = null
  const load = () =>
    (ready ??= (typeof kit === 'function' ? kit() : Promise.resolve(kit)).catch((error: unknown) => {
      ready = null
      throw error
    }))

  async function callTool(name: string, input: unknown) {
    try {
      const own = await load()
      if (!own.tools.some((tool) => tool.name === name)) return text(`Unknown tool: ${name}`, true)
      return text(await own.call(name, input))
    } catch (error) {
      // A bad argument, a refusal or an unreachable backend is something the model can read and act on.
      return text(error instanceof ToolInputError || error instanceof Refusal ? error.message : `The backend could not be reached: ${said(error)}`, true)
    }
  }

  /** Answers one JSON-RPC message. Notifications get no answer (null). */
  async function handle(message: unknown): Promise<Response | null> {
    const m = (message ?? {}) as Request
    const id = m.id ?? null
    const reply = (result: unknown): Response => ({ jsonrpc: '2.0', id, result })
    const fail = (code: number, msg: string): Response => ({ jsonrpc: '2.0', id, error: { code, message: msg } })
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m.id === undefined ? null : fail(-32600, 'Invalid request')
    // A message without an id is a notification: act on it if need be, never answer.
    if (m.id === undefined) return null

    switch (m.method) {
      case 'initialize': {
        const asked = String(m.params?.protocolVersion ?? '')
        const own = await load().catch(() => null)
        return reply({
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'waretrack', title: own?.title ?? 'WareTrack', version },
          ...(own ? { instructions: own.instructions } : {}),
        })
      }
      case 'ping':
        return reply({})
      case 'tools/list':
        try {
          return reply({
            tools: (await load()).tools.map((tool) => ({
              name: tool.name,
              title: tool.title,
              description: tool.description,
              inputSchema: tool.input_schema,
              annotations: { readOnlyHint: tool.effect === 'read', destructiveHint: !!tool.final, idempotentHint: !tool.final, openWorldHint: false },
            })),
          })
        } catch (error) {
          return fail(-32603, `The backend could not be reached: ${said(error)}`)
        }
      case 'tools/call': {
        const name = m.params?.name
        if (typeof name !== 'string') return fail(-32602, 'tools/call needs a tool name')
        return reply(await callTool(name, m.params?.arguments))
      }
      default:
        return fail(-32601, `Method not found: ${m.method}`)
    }
  }

  return { handle }
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** Asks a backend over HTTP; `what` names it in the message of an error. */
export async function askBackend<T>(root: string, path: string, fetcher: typeof fetch): Promise<T> {
  const what = path.slice(1).split('?')[0]
  const res = await fetcher(`${root}${path}`)
  // The reference server refuses a host name it was not told about; say which, and where it goes.
  if (res.status === 403) throw new Error(`${what} answered 403: a WareTrack server answers so to a host name it does not know, so add ${JSON.stringify(hostOf(root))} to its ALLOWED_HOSTS (or --allowed-hosts)`)
  if (!res.ok) throw new Error(`${what} answered ${res.status}`)
  return (await res.json()) as T
}

/** Posts a command; a refusal is an answer, anything else is a broken link. */
export async function postCommand(root: string, command: unknown, answers: readonly number[], fetcher: typeof fetch): Promise<{ ok: true } | { ok: false; reason: string }> {
  const res = await fetcher(`${root}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
  if (res.ok || answers.includes(res.status)) return (await res.json()) as { ok: true } | { ok: false; reason: string }
  throw new Error(`commands answered ${res.status}`)
}
