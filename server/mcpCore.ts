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
  tools: readonly McpTool[]
  /** Runs a tool whose name and input have not been checked yet. Throws what should be said to the model. */
  call(name: string, input: unknown): Promise<unknown>
  /** The pages its tools are shown with. */
  pages?: readonly McpPage[]
}
export interface McpTool extends ToolSpec {
  title: string
  /** Cannot be undone. */
  final?: boolean
  /** The page that shows what it answers, by its address: the tool is offered only to a client that can show one. */
  page?: string
}
/** A page a client shows within the conversation (the MCP Apps extension): one HTML document that loads nothing. */
export interface McpPage {
  uri: `ui://${string}`
  name: string
  description: string
  html: string
}

/** What a tool with a page answers: a few words for the model, and what the page draws, which the model is not given. */
export class Shown {
  readonly text: string
  readonly data: object
  constructor(text: string, data: object) {
    this.text = text
    this.data = data
  }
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
type Response = { jsonrpc: '2.0'; id: Id; result: unknown } | { jsonrpc: '2.0'; id: Id; error: { code: number; message: string; data?: unknown } }

/**
 * The revisions of the protocol this server speaks, newest first. Since 2026-07-28 there is no handshake: every request
 * says which revision it is in and what its client can do. Before, a client said so once, with `initialize`. Which of
 * the two a request is shows in the request itself, so both kinds of client are served, also side by side.
 */
const STATELESS = ['2026-07-28']
const HANDSHAKE = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const META = 'io.modelcontextprotocol/'

/** The extension that shows a tool's page in the conversation, and the one kind of page there is. */
const APPS = 'io.modelcontextprotocol/ui'
const PAGE_TYPE = 'text/html;profile=mcp-app'
/** How long a client may go by a list it was given, in ms: a twin's tools are asked for once, when this server starts. */
const FRESH_MS = 60_000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Whether a client with these capabilities shows pages. */
function showsPages(capabilities: unknown) {
  const own = isObject(capabilities) && isObject(capabilities.extensions) ? capabilities.extensions[APPS] : undefined
  return isObject(own) && Array.isArray(own.mimeTypes) && own.mimeTypes.includes(PAGE_TYPE)
}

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

  /** What the client of the handshake can do: it says so once, and it is the only one on its connection. */
  let agreed: unknown = null

  const offered = (own: McpKit, pages: boolean) => own.tools.filter((tool) => tool.page === undefined || pages)

  async function callTool(name: string, input: unknown, pages: boolean) {
    try {
      const own = await load()
      if (!offered(own, pages).some((tool) => tool.name === name)) return text(`Unknown tool: ${name}`, true)
      const answer = await own.call(name, input)
      return answer instanceof Shown ? { ...text(answer.text), structuredContent: answer.data } : text(answer)
    } catch (error) {
      // A bad argument, a refusal or an unreachable backend is something the model can read and act on.
      return text(error instanceof ToolInputError || error instanceof Refusal ? error.message : `The backend could not be reached: ${said(error)}`, true)
    }
  }

  /** Answers one JSON-RPC message. Notifications get no answer (null). */
  async function handle(message: unknown): Promise<Response | null> {
    const m = (message ?? {}) as Request
    const id = m.id ?? null
    const fail = (code: number, msg: string, data?: unknown): Response => ({ jsonrpc: '2.0', id, error: { code, message: msg, ...(data === undefined ? {} : { data }) } })
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m.id === undefined ? null : fail(-32600, 'Invalid request')
    // A message without an id is a notification: act on it if need be, never answer.
    if (m.id === undefined) return null

    const meta = isObject(m.params?._meta) ? m.params._meta : {}
    const asked = meta[`${META}protocolVersion`]
    const stateless = m.method !== 'initialize' && (asked !== undefined || m.method === 'server/discover')
    if (stateless) {
      if (typeof asked !== 'string') return fail(-32602, `Every request needs ${META}protocolVersion in its _meta`)
      if (!STATELESS.includes(asked)) return fail(-32022, 'Unsupported protocol version', { supported: [...STATELESS, ...HANDSHAKE], requested: asked })
      if (!isObject(meta[`${META}clientCapabilities`])) return fail(-32602, `Every request needs ${META}clientCapabilities in its _meta`)
    }
    const pages = showsPages(stateless ? meta[`${META}clientCapabilities`] : agreed)
    const about = (own: McpKit | null) => ({ name: 'lindworm', title: own?.title ?? 'Lindworm', version })
    const reply = (result: object): Response => ({ jsonrpc: '2.0', id, result: stateless ? { ...result, resultType: 'complete', _meta: { [`${META}serverInfo`]: { name: 'lindworm', version } } } : result })
    /** One a client may keep for a while: only where the handshake is gone does it hear for how long. */
    const lasting = (result: object, ttlMs = FRESH_MS) => reply(stateless ? { ...result, ttlMs, cacheScope: 'private' } : result)
    const capabilities = (own: McpKit | null) => ({ tools: {}, ...(own?.pages?.length ? { resources: {}, extensions: { [APPS]: {} } } : {}) })
    const away = (error: unknown) => fail(-32603, `The backend could not be reached: ${said(error)}`)

    switch (m.method) {
      case 'server/discover': {
        const own = await load().catch(() => null)
        // Without its backend it does not know yet what it offers, so that is not for keeping.
        return lasting({ supportedVersions: [...STATELESS, ...HANDSHAKE], capabilities: capabilities(own), ...(own ? { instructions: own.instructions } : {}) }, own ? FRESH_MS : 0)
      }
      case 'initialize': {
        const wanted = String(m.params?.protocolVersion ?? '')
        agreed = m.params?.capabilities
        const own = await load().catch(() => null)
        return reply({
          protocolVersion: HANDSHAKE.includes(wanted) ? wanted : HANDSHAKE[0],
          capabilities: capabilities(own),
          serverInfo: about(own),
          ...(own ? { instructions: own.instructions } : {}),
        })
      }
      case 'ping':
        if (stateless) break
        return reply({})
      case 'tools/list':
        try {
          return lasting({
            tools: offered(await load(), pages).map((tool) => ({
              name: tool.name,
              title: tool.title,
              description: tool.description,
              inputSchema: tool.input_schema,
              annotations: { readOnlyHint: tool.effect !== 'operation', destructiveHint: !!tool.final, idempotentHint: !tool.final, openWorldHint: false },
              ...(tool.page === undefined ? {} : { _meta: { ui: { resourceUri: tool.page } } }),
            })),
          })
        } catch (error) {
          return away(error)
        }
      case 'tools/call': {
        const name = m.params?.name
        if (typeof name !== 'string') return fail(-32602, 'tools/call needs a tool name')
        return reply(await callTool(name, m.params?.arguments, pages))
      }
      case 'resources/list':
      case 'resources/templates/list':
      case 'resources/read':
        try {
          const own = (await load()).pages ?? []
          if (!own.length) break
          if (m.method === 'resources/templates/list') return lasting({ resourceTemplates: [] })
          if (m.method === 'resources/list') return lasting({ resources: own.map(({ uri, name, description }) => ({ uri, name, description, mimeType: PAGE_TYPE })) })
          const page = own.find(({ uri }) => uri === m.params?.uri)
          if (!page) return fail(stateless ? -32602 : -32002, 'Resource not found', { uri: m.params?.uri })
          // Nothing declared: the client lets it load nothing, and it needs nothing.
          return lasting({ contents: [{ uri: page.uri, mimeType: PAGE_TYPE, text: page.html, _meta: { ui: { prefersBorder: true } } }] })
        } catch (error) {
          return away(error)
        }
    }
    return fail(-32601, `Method not found: ${m.method}`)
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

/** `fetch` for a backend behind something that signs callers in: `token` goes with every request. */
export const signed = (token: string | undefined, fetcher: typeof fetch = fetch): typeof fetch =>
  !token
    ? fetcher
    : (url, init) => {
        const headers = new Headers(init?.headers)
        headers.set('Authorization', `Bearer ${token}`)
        return fetcher(url, { ...init, headers })
      }

/** Asks a backend over HTTP; `what` names it in the message of an error. */
export async function askBackend<T>(root: string, path: string, fetcher: typeof fetch): Promise<T> {
  const what = path.slice(1).split('?')[0]
  const res = await fetcher(`${root}${path}`)
  // The reference server refuses a host name it was not told about; say which, and where it goes.
  if (res.status === 403) throw new Error(`${what} answered 403: a Lindworm server answers so to a host name it does not know, so add ${JSON.stringify(hostOf(root))} to its ALLOWED_HOSTS (or --allowed-hosts). A proxy before it that wants a sign-in takes a token in LINDWORM_API_TOKEN`)
  if (!res.ok) throw new Error(`${what} answered ${res.status}`)
  return (await res.json()) as T
}

/** Posts a command; a refusal is an answer, anything else is a broken link. */
export async function postCommand(root: string, command: unknown, answers: readonly number[], fetcher: typeof fetch): Promise<{ ok: true } | { ok: false; reason: string }> {
  const res = await fetcher(`${root}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
  if (res.ok || answers.includes(res.status)) return (await res.json()) as { ok: true } | { ok: false; reason: string }
  throw new Error(`commands answered ${res.status}`)
}
