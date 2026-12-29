import type { Command, CommandResult, Snapshot } from '../src/domains/warehouse/protocol/contract.ts'
import { OPERATION_TOOLS, summariseSnapshot, toCommand } from '../src/domains/warehouse/protocol/tools.ts'
import { checkInput, type ToolSpec } from '../src/embed/toolSpec.ts'
import { COMMAND_ANSWERS } from '../src/twin/httpFeed.ts'
import { askBackend, postCommand, Refusal, type McpKit } from './mcpCore.ts'

/**
 * What an assistant without a view may ask of the warehouse's backend: the same yard to reason about, and the same four
 * operator commands to act with, by the contract's snapshot and command endpoints.
 */
export interface Backend {
  snapshot(): Promise<Snapshot>
  command(command: Command): Promise<CommandResult>
}

const SITES = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'] as const

const READ_TOOLS: ToolSpec[] = [
  {
    name: 'get_yard_overview',
    description:
      'Read the current state of the logistics yard from the backend: the clock, each site (fill, low stock, trucks docked or reversing into a bay and trucks inbound, bays in use, closed bays), every truck (site, dock, carrier, status, pallets done, ETA, and where reported the planned and actual arrival at the gate and the reason for a delay), dock and forklift, and the latest events. Call this before answering questions about the yard or sending a command. Pass a site to narrow it down.',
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

/** `readOnly` leaves the operator commands out: an assistant that can look but not touch. */
export function warehouseKit(backend: Backend, { readOnly = false } = {}): McpKit {
  const tools = readOnly ? READ_TOOLS : [...READ_TOOLS, ...OPERATION_TOOLS]
  return {
    title: 'WareTrack logistics yard',
    instructions:
      'Tools for a logistics yard: five warehouse sites (WH-01 to WH-05) with dock bays, trucks and forklifts. Read with get_yard_overview before acting. Commands are requests to the backend: "accepted" means it will happen, and the result shows on the next read.',
    // Sending a truck off early cannot be undone: the pallets not yet moved stay behind.
    tools: tools.map((tool) => ({ ...tool, title: TITLES[tool.name], final: tool.name === 'depart_truck_now' })),
    async call(name, input) {
      const command = toCommand(name, input)
      if (command) {
        const answer = await backend.command(command)
        if (!answer.ok) throw new Refusal(`Rejected: ${answer.reason}.`)
        return 'Accepted. The change will show in get_yard_overview shortly.'
      }
      const a = checkInput(tools.find((tool) => tool.name === name)!, input)
      const snapshot = await backend.snapshot()
      const summary = summariseSnapshot(snapshot, a.site as string | undefined)
      if (name === 'get_yard_overview') return summary
      // "docked" as the overview counts it: a truck reversing into its bay is docked too.
      if (name === 'list_trucks') return summary.trucks.filter((t) => !a.status || t.status === a.status || (a.status === 'docked' && t.status === 'docking'))
      const booked = new Set(snapshot.trucks.map((t) => t.dockId))
      return summary.docks.filter((d) => !d.closed && !booked.has(d.id)).map((d) => d.id)
    },
  }
}

/** The backend over HTTP, as the contract describes it. */
export function httpBackend(base: string, fetcher: typeof fetch = fetch): Backend {
  const root = base.replace(/\/$/, '')
  return {
    snapshot: () => askBackend<Snapshot>(root, '/snapshot', fetcher),
    command: async (command) => (await postCommand(root, command, COMMAND_ANSWERS, fetcher)) as CommandResult,
  }
}
