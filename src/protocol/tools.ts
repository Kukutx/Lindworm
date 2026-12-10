import type { Command, Snapshot } from './contract'

/**
 * The contract as tools: what a language model (or anything else that speaks
 * in named calls with JSON arguments) can ask of a logistics backend.
 *
 * The same definitions serve two callers. The view offers them through its
 * host API, next to tools that move the camera (`src/embed/tools.ts`); the MCP
 * server (`server/mcp.ts`) offers them to assistants that have no view at
 * all. Nothing here touches a browser or a network.
 */
export type JsonSchema = {
  type: 'object'
  properties: Record<string, { type: string; description?: string; enum?: readonly string[]; minimum?: number; maximum?: number }>
  required?: string[]
  additionalProperties: false
}

export interface ToolSpec {
  name: string
  description: string
  input_schema: JsonSchema
  /**
   * What calling it does, so a host can decide what needs a person's say-so:
   *   read       looks, changes nothing
   *   view       changes what is on screen, nothing in the business
   *   operation  changes what happens in the yard
   */
  effect: 'read' | 'view' | 'operation'
}

const obj = (properties: JsonSchema['properties'], required: string[] = []): JsonSchema => ({ type: 'object', properties, required, additionalProperties: false })

/** The four operator commands, one tool each. */
export const OPERATION_TOOLS: ToolSpec[] = [
  {
    name: 'set_dock_closed',
    description:
      'Close a dock bay to new trucks, or reopen it. A truck already assigned to the bay still finishes; no new truck is booked on a closed bay. Use for maintenance or to hold a bay free.',
    input_schema: obj({ dock_id: { type: 'string', description: 'Dock id, for example "WH-02:Bay 3".' }, closed: { type: 'boolean', description: 'true closes the bay, false reopens it.' } }, ['dock_id', 'closed']),
    effect: 'operation',
  },
  {
    name: 'set_truck_held',
    description: 'Hold an inbound truck at the gate, or release one that is held. Only a truck that has not yet passed the gate (status enroute or gate) can be held.',
    input_schema: obj({ truck_id: { type: 'string', description: 'Truck id, for example "TRK-2148".' }, held: { type: 'boolean', description: 'true holds the truck at the gate, false releases it.' } }, ['truck_id', 'held']),
    effect: 'operation',
  },
  {
    name: 'depart_truck_now',
    description: 'Send a truck that is part-way through loading or unloading on its way with what it has. The pallets not yet handled stay behind. Only applies to a docked truck with work left.',
    input_schema: obj({ truck_id: { type: 'string', description: 'Truck id, for example "TRK-2148".' } }, ['truck_id']),
    effect: 'operation',
  },
  {
    name: 'set_forklift_resting',
    description: 'Send a forklift to charge until full, taking no new jobs meanwhile (another one takes over its truck), or put a resting forklift back on call.',
    input_schema: obj({ forklift_id: { type: 'string', description: 'Forklift id, for example "FL-07".' }, resting: { type: 'boolean', description: 'true sends it to charge until full, false puts it back on call.' } }, ['forklift_id', 'resting']),
    effect: 'operation',
  },
]

/** What running a tool answers: something to hand straight back to the model. */
export type ToolResult = { ok: true; result: unknown } | { ok: false; error: string }

export class ToolInputError extends Error {}

/** Checks tool input against its schema: required fields, types, enumerations, no extras. */
export function checkInput(spec: ToolSpec, input: unknown): Record<string, unknown> {
  if (input === undefined || input === null) input = {}
  if (typeof input !== 'object' || Array.isArray(input)) throw new ToolInputError(`${spec.name}: input must be an object`)
  const given = input as Record<string, unknown>
  const { properties, required = [] } = spec.input_schema
  for (const key of required) if (given[key] === undefined) throw new ToolInputError(`${spec.name}: "${key}" is required`)
  for (const [key, value] of Object.entries(given)) {
    const rule = properties[key]
    if (!rule) throw new ToolInputError(`${spec.name}: unknown field "${key}"`)
    const type = rule.type === 'integer' ? 'number' : rule.type
    if (typeof value !== type || (rule.type === 'integer' && !Number.isInteger(value))) throw new ToolInputError(`${spec.name}: "${key}" must be ${rule.type === 'integer' ? 'an integer' : `a ${rule.type}`}`)
    if (rule.enum && !rule.enum.includes(value as string)) throw new ToolInputError(`${spec.name}: "${key}" must be one of ${rule.enum.join(', ')}`)
    if (typeof value === 'number' && ((rule.minimum !== undefined && value < rule.minimum) || (rule.maximum !== undefined && value > rule.maximum))) throw new ToolInputError(`${spec.name}: "${key}" is out of range`)
  }
  return given
}

/** Turns a call to one of the operation tools into the command it stands for, or null if it is not one. */
export function toCommand(name: string, input: unknown): Command | null {
  const spec = OPERATION_TOOLS.find((tool) => tool.name === name)
  if (!spec) return null
  const a = checkInput(spec, input)
  switch (name) {
    case 'set_dock_closed':
      return { type: 'dock.setClosed', dockId: a.dock_id as string, closed: a.closed as boolean }
    case 'set_truck_held':
      return { type: 'truck.setHeld', truckId: a.truck_id as string, held: a.held as boolean }
    case 'depart_truck_now':
      return { type: 'truck.departNow', truckId: a.truck_id as string }
    case 'set_forklift_resting':
      return { type: 'forklift.setResting', forkliftId: a.forklift_id as string, resting: a.resting as boolean }
    default:
      return null
  }
}

/** Tool definitions in the shape the Anthropic Messages API takes. */
export const toAnthropicTools = (tools: ToolSpec[]) => tools.map(({ name, description, input_schema }) => ({ name, description, input_schema }))

/** Tool definitions in the shape OpenAI-style function calling takes. */
export const toOpenAITools = (tools: ToolSpec[]) => tools.map(({ name, description, input_schema }) => ({ type: 'function' as const, function: { name, description, parameters: input_schema } }))

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(Math.floor(minutes) % 60).padStart(2, '0')}`

/**
 * A snapshot boiled down to what a model needs to reason about the yard: a
 * line per site, then the trucks, bays and forklifts, in plain fields. Much
 * smaller than the snapshot itself, and stable enough to prompt against.
 */
export function summariseSnapshot(s: Snapshot, site?: string) {
  const wanted = <T extends { id: string }>(list: T[], siteOf: (item: T) => string) => (site ? list.filter((item) => siteOf(item) === site) : list)
  const dockSite = (id: string) => id.split(':')[0]
  const trucks = wanted(s.trucks, (t) => t.siteId)
  const docks = wanted(s.docks, (d) => dockSite(d.id))
  return {
    clock: hhmm(s.clock),
    sites: wanted(s.sites, (x) => x.id).map((x) => ({
      id: x.id,
      fillPercent: Math.round((x.stock / x.capacity) * 100),
      stock: x.stock,
      capacity: x.capacity,
      onTimePercent: x.onTime,
      lowStock: x.inventory.filter((i) => i.status === 'Low Stock').map((i) => i.product),
      // At a bay or reversing into one, and on the road or at the gate: the host summary's `trucksOnSite` and
      // `trucksInbound`. Every truck not yet gone is in one of the two.
      trucksDocked: s.trucks.filter((t) => t.siteId === x.id && (t.status === 'docked' || t.status === 'docking')).length,
      trucksInbound: s.trucks.filter((t) => t.siteId === x.id && (t.status === 'enroute' || t.status === 'gate')).length,
      // Bays with a truck docked or reversing in: the host summary's `docksInUse`, what the interface shows as in use.
      docksInUse: s.docks.filter((d) => dockSite(d.id) === x.id && s.trucks.some((t) => t.dockId === d.id && (t.status === 'docked' || t.status === 'docking'))).length,
      docksClosed: s.docks.filter((d) => dockSite(d.id) === x.id && d.closed).length,
    })),
    trucks: trucks.map((t) => ({ id: t.id, site: t.siteId, dock: t.dockId, carrier: t.carrier, flow: t.flow, status: t.status, held: t.held, pallets: `${t.palletsDone}/${t.palletsTotal}`, ...(t.etaMinutes === undefined ? {} : { etaMinutes: t.etaMinutes }), destination: t.shipment.destination })),
    docks: docks.map((d) => ({ id: d.id, closed: d.closed, truck: s.trucks.find((t) => t.dockId === d.id && t.status !== 'enroute' && t.status !== 'gate')?.id ?? null, trucksToday: d.trucksToday })),
    // A forklift is at the site it is reported at; failing that, at the site of the truck it serves. An idle one with no site given cannot be placed, so a one-site summary leaves it out.
    forklifts: s.forklifts.filter((f) => !site || (f.siteId === undefined ? trucks.some((t) => t.id === f.truckId) : f.siteId === site)).map((f) => ({ id: f.id, status: f.status, battery: f.battery, truck: f.truckId })),
    recentEvents: s.events.slice(0, 8).map((e) => ({ at: hhmm(e.at), code: e.code, ...e.params })),
  }
}
