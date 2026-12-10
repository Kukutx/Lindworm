import { has } from '../app/config'
import { OPERATION_TOOLS, ToolInputError, checkInput, toCommand, type ToolResult, type ToolSpec } from '../protocol/tools'
import { searchWorld } from '../sim/search'
import type { EntityKind } from '../types'
import type { HostApi } from './api'

/**
 * The view as a set of tools for an assistant.
 *
 * A model that has been asked "which bay is free at Northgate, and show me"
 * needs three things: to read the yard, to turn words into references, and to
 * point the view at an answer. These are those tools, plus the operator
 * commands. `api.tools()` lists them; `api.callTool(name, input)` runs one and
 * answers in a form that can go straight back to the model.
 */
const KINDS = ['site', 'truck', 'forklift', 'pallet', 'dock', 'charger', 'container'] as const
const SITES = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'] as const
const none = { type: 'object', properties: {}, additionalProperties: false } as const

export const VIEW_TOOLS: ToolSpec[] = [
  {
    name: 'get_state',
    description:
      'Read the current state of the logistics yard: the clock, each site (fill, bays in use, trucks docked and inbound, alerts), every truck (site, dock, status, pallets done, minutes left), dock, forklift and open alert, and what the 3D view is showing. Call this before answering questions about the yard or acting on it.',
    input_schema: none,
    effect: 'read',
  },
  {
    name: 'find',
    description: 'Find things in the yard by any text that identifies them: an id, a site name, a carrier, a driver, a shipment number, a product. Returns references that `select` accepts.',
    input_schema: { type: 'object', properties: { query: { type: 'string', description: 'Text to look for.' }, kind: { type: 'string', enum: KINDS, description: 'Only return this kind of thing.' } }, required: ['query'], additionalProperties: false },
    effect: 'read',
  },
  {
    name: 'select',
    description: 'Select something in the 3D view: the camera glides to it and its detail card opens. Use it to show the user what you are talking about.',
    input_schema: { type: 'object', properties: { kind: { type: 'string', enum: KINDS }, id: { type: 'string', description: 'Its id, as returned by get_state or find.' } }, required: ['kind', 'id'], additionalProperties: false },
    effect: 'view',
  },
  { name: 'clear_selection', description: 'Clear the selection in the 3D view.', input_schema: none, effect: 'view' },
  {
    name: 'go_to_site',
    description: 'Move the 3D view to a site, out in its yard.',
    input_schema: { type: 'object', properties: { site: { type: 'string', enum: SITES } }, required: ['site'], additionalProperties: false },
    effect: 'view',
  },
  { name: 'show_network', description: 'Zoom the 3D view out to all sites at once, each with a status card.', input_schema: none, effect: 'view' },
  {
    name: 'enter_building',
    description: 'Step inside a site building in the 3D view, to see its racking, dock doors and forklifts at true scale.',
    input_schema: { type: 'object', properties: { site: { type: 'string', enum: SITES } }, required: ['site'], additionalProperties: false },
    effect: 'view',
  },
  { name: 'exit_building', description: 'Step back out of a building to the yard.', input_schema: none, effect: 'view' },
]

/** Everything the view offers: looking, pointing, the operator commands, and whatever a deployment has added. */
export const TOOLS: ToolSpec[] = [...VIEW_TOOLS, ...OPERATION_TOOLS]

export type { ToolResult }

/** What a deployment's own tool does: it is given checked input and the host API, and returns what the model should read. */
export type ToolHandler = (input: Record<string, unknown>, api: HostApi) => unknown | Promise<unknown>

const custom = new Map<string, ToolHandler>()

/**
 * Adds a tool beside the built-in ones. Its input is checked against its
 * schema before the handler runs, and whatever the handler returns (or
 * throws) is turned into an answer. A built-in tool cannot be replaced.
 */
export function addTool(spec: ToolSpec, run: ToolHandler) {
  if (!spec?.name || typeof run !== 'function' || (TOOLS.some((tool) => tool.name === spec.name) && !custom.has(spec.name))) return
  if (!custom.has(spec.name)) TOOLS.push(spec)
  else TOOLS[TOOLS.findIndex((tool) => tool.name === spec.name)] = spec
  custom.set(spec.name, run)
}

/** Runs a tool against the host API. Never throws: a bad call is an answer too. */
export async function callTool(api: HostApi, name: string, input: unknown): Promise<ToolResult> {
  const spec = TOOLS.find((tool) => tool.name === name)
  if (!spec) return { ok: false, error: `unknown tool: ${name}` }
  try {
    const command = toCommand(name, input)
    if (command) {
      const answer = await api.command(command)
      return answer.ok ? { ok: true, result: 'accepted; the change will appear in get_state shortly' } : { ok: false, error: `rejected: ${answer.reason}` }
    }
    const a = checkInput(spec, input)
    // Read-only means read-only: an added tool that changes the yard is refused like the built-in ones.
    if (spec.effect === 'operation' && !has('actions')) return { ok: false, error: 'rejected: forbidden' }
    const handler = custom.get(name)
    if (handler) return { ok: true, result: (await handler(a, api)) ?? null }
    switch (name) {
      case 'get_state':
        return { ok: true, result: api.getState() }
      case 'find':
        return { ok: true, result: searchWorld(a.query as string, 12, a.kind as EntityKind | undefined) }
      case 'select':
        return api.select({ kind: a.kind as EntityKind, id: a.id as string }) ? { ok: true, result: 'selected' } : { ok: false, error: `no ${a.kind} with id "${a.id}"; use find to look it up` }
      case 'clear_selection':
        api.select(null)
        return { ok: true, result: 'cleared' }
      case 'go_to_site':
        return api.goToSite(a.site as never) ? { ok: true, result: 'moved' } : { ok: false, error: 'unknown site' }
      case 'show_network':
        api.showNetwork()
        return { ok: true, result: 'showing the network' }
      case 'enter_building':
        return api.enterSite(a.site as never) ? { ok: true, result: 'inside' } : { ok: false, error: 'cannot step inside that site' }
      case 'exit_building':
        api.exitSite()
        return { ok: true, result: 'back in the yard' }
      default:
        return { ok: false, error: `unknown tool: ${name}` }
    }
  } catch (error) {
    return { ok: false, error: error instanceof ToolInputError ? error.message : String(error) }
  }
}
