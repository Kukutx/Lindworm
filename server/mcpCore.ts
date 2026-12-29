import type { Command, CommandResult, Snapshot } from '../src/domains/warehouse/protocol/contract.ts'
import { COMMAND_ANSWERS } from '../src/twin/httpFeed.ts'
import { OPERATION_TOOLS, ToolInputError, checkInput, summariseSnapshot, toCommand, type ToolSpec } from '../src/domains/warehouse/protocol/tools.ts'

/**
 * A Model Context Protocol server over the backend contract.
 *
 * It gives an assistant that has no 3D view — Claude Code, Claude Desktop,
 * Codex, anything that speaks MCP — the same yard to reason about and the
 * same four operator commands to act with, by calling the backend's snapshot
 * and command endpoints. This file is the protocol and nothing else: it is
 * handed a way to reach the backend and answers JSON-RPC messages, so it can
 * be tested without a process or a network. `mcp.ts` puts it on stdio.
 */
export interface Backend {
  snapshot(): Promise<Snapshot>
  command(command: Command): Promise<CommandResult>
}

export interface McpOptions {
  /** Leave the operator commands out: an assistant that can look but not touch. */
  readOnly?: boolean
  version?: string
}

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
const SITES = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'] as const

const READ_TOOLS: ToolSpec[] = [
  {
    name: 'get_yard_overview',
    description:
      'Read the current state of the logistics yard from the backend: the clock, each site (fill, low stock, trucks docked or reversing into a bay and trucks inbound, bays in use, closed bays), every truck (site, dock, carrier, status, pallets done, ETA), dock and forklift, and the latest events. Call this before answering questions about the yard or sending a command. Pass a site to narrow it down.',
    input_schema: { type: 'object', properties: { site: { type: 'string', enum: SITES, description: 'Only this site.' } }, additionalProperties: false },
    effect: 'read',
  },
  {
    name: 'list_trucks',
    description:
      'List trucks, optionally only those at one site or in one status: enroute (on the road), gate (at the gate), docking (reversing into its bay) or docked (at its bay, or reversing into it: the trucks the overview counts in trucksDocked).',
    input_schema: { type: 'object', properties: { site: { type: 'string', enum: SITES }, status: { type: 'string', enum: ['enroute', 'gate', 'docking', 'docked'] } }, additionalProperties: false },
    effect: 'read',
  },
  {
    name: 'find_free_docks',
    description: 'List dock bays that are open and have no truck on them or booked for them, optionally at one site.',
    input_schema: { type: 'object', properties: { site: { type: 'string', enum: SITES } }, additionalProperties: false },
    effect: 'read',
  },
]

const TITLES: Record<string, string> = {
  get_yard_overview: 'Yard overview',
  list_trucks: 'List trucks',
  find_free_docks: 'Find free docks',
  set_dock_closed: 'Close or reopen a dock',
  set_truck_held: 'Hold or release a truck',
  depart_truck_now: 'Send a truck away early',
  set_forklift_resting: 'Rest or recall a forklift',
}

const text = (value: unknown, isError = false) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }], ...(isError ? { isError: true } : {}) })

export function createMcpServer(backend: Backend, options: McpOptions = {}) {
  const tools = options.readOnly ? READ_TOOLS : [...READ_TOOLS, ...OPERATION_TOOLS]

  async function callTool(name: string, input: unknown) {
    const spec = tools.find((tool) => tool.name === name)
    if (!spec) return text(`Unknown tool: ${name}`, true)
    try {
      const command = toCommand(name, input)
      if (command) {
        const answer = await backend.command(command)
        return answer.ok ? text('Accepted. The change will show in get_yard_overview shortly.') : text(`Rejected: ${answer.reason}.`, true)
      }
      const a = checkInput(spec, input)
      const snapshot = await backend.snapshot()
      const summary = summariseSnapshot(snapshot, a.site as string | undefined)
      switch (name) {
        case 'get_yard_overview':
          return text(summary)
        case 'list_trucks':
          // "docked" as the overview counts it: a truck reversing into its bay is docked too.
          return text(summary.trucks.filter((t) => !a.status || t.status === a.status || (a.status === 'docked' && t.status === 'docking')))
        case 'find_free_docks': {
          const booked = new Set(snapshot.trucks.map((t) => t.dockId))
          return text(summary.docks.filter((d) => !d.closed && !booked.has(d.id)).map((d) => d.id))
        }
        default:
          return text(`Unknown tool: ${name}`, true)
      }
    } catch (error) {
      // A bad argument or an unreachable backend is something the model can read and act on.
      return text(error instanceof ToolInputError ? error.message : `The backend could not be reached: ${error instanceof Error ? error.message : String(error)}`, true)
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
        return reply({
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'waretrack', title: 'WareTrack logistics yard', version: options.version ?? '0.0.0' },
          instructions:
            'Tools for a logistics yard: five warehouse sites (WH-01 to WH-05) with dock bays, trucks and forklifts. Read with get_yard_overview before acting. Commands are requests to the backend: "accepted" means it will happen, and the result shows on the next read.',
        })
      }
      case 'ping':
        return reply({})
      case 'tools/list':
        return reply({
          tools: tools.map((tool) => ({
            name: tool.name,
            title: TITLES[tool.name],
            description: tool.description,
            inputSchema: tool.input_schema,
            // Sending a truck off early cannot be undone: the pallets not yet moved stay behind.
            annotations: { readOnlyHint: tool.effect === 'read', destructiveHint: tool.name === 'depart_truck_now', idempotentHint: tool.name !== 'depart_truck_now', openWorldHint: false },
          })),
        })
      case 'tools/call': {
        const name = m.params?.name
        if (typeof name !== 'string') return fail(-32602, 'tools/call needs a tool name')
        return reply(await callTool(name, m.params?.arguments))
      }
      default:
        return fail(-32601, `Method not found: ${m.method}`)
    }
  }

  return { handle, tools }
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** The backend over HTTP, as the contract describes it. */
export function httpBackend(base: string, fetcher: typeof fetch = fetch): Backend {
  const root = base.replace(/\/$/, '')
  return {
    async snapshot() {
      const res = await fetcher(`${root}/snapshot`)
      // The reference server refuses a host name it was not told about; say which, and where it goes.
      if (res.status === 403) throw new Error(`snapshot answered 403: a WareTrack server answers so to a host name it does not know, so add ${JSON.stringify(hostOf(root))} to its ALLOWED_HOSTS (or --allowed-hosts)`)
      if (!res.ok) throw new Error(`snapshot answered ${res.status}`)
      return (await res.json()) as Snapshot
    },
    async command(command) {
      const res = await fetcher(`${root}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
      if (res.ok || COMMAND_ANSWERS.includes(res.status)) return (await res.json()) as CommandResult
      throw new Error(`commands answered ${res.status}`)
    },
  }
}
