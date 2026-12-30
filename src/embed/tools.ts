import { has } from '../app/config'
import { domain, type Projector } from '../domain'
import { countsBusy } from '../store/busy'
import { keepsPast } from '../store/replay'
import type { HostApi, Outcome } from './api'
import { ToolInputError, checkInput, type ToolResult, type ToolSpec } from './toolSpec'

/**
 * The view as a set of tools for an assistant.
 *
 * A model that has been asked "which bay is free at Northgate, and show me"
 * needs three things: to read the yard, to turn words into references, and to
 * point the view at an answer. These are those tools, plus the operator
 * commands. `api.tools()` lists them; `api.callTool(name, input)` runs one and
 * answers in a form that can go straight back to the model.
 */
const none = { type: 'object', properties: {}, additionalProperties: false } as const

/** The tools that look at the world and point the view, worded for the domain shown: its kinds, its sites. */
export function viewTools(): ToolSpec[] {
  const { kinds, places, interior, storeys, describe } = domain()
  const words = describe()
  const KINDS = Object.keys(kinds)
  const SITES = [...places]
  const site = { type: 'string', enum: SITES }
  const projector = has('whatIf') ? domain().projector : undefined
  return [
    { name: 'get_state', description: words.state, input_schema: none, effect: 'read' },
    {
      name: 'find',
      description: words.find,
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
    { name: 'go_to_site', description: 'Move the 3D view to a site, outside its buildings.', input_schema: { type: 'object', properties: { site }, required: ['site'], additionalProperties: false }, effect: 'view' },
    { name: 'show_network', description: 'Zoom the 3D view out to all sites at once, each with a status card.', input_schema: none, effect: 'view' },
    ...(interior
      ? ([
          { name: 'enter_building', description: words.interior, input_schema: { type: 'object', properties: { site }, required: ['site'], additionalProperties: false }, effect: 'view' },
          { name: 'exit_building', description: 'Step back out of a building.', input_schema: none, effect: 'view' },
        ] satisfies ToolSpec[])
      : []),
    ...(storeys
      ? ([
          {
            name: 'show_floor',
            description: `Show one storey of a building in the 3D view, or the whole building if floor is left out. Storeys by site: ${SITES.filter((id) => storeys.of(id).length).map((id) => `${id}: ${storeys.of(id).map((f) => `${f.id} (${f.name})`).join(', ')}`).join('; ')}.`,
            input_schema: { type: 'object', properties: { site, floor: { type: 'string', description: 'The id of the storey.' } }, required: ['site'], additionalProperties: false },
            effect: 'view',
          },
        ] satisfies ToolSpec[])
      : []),
    ...(keepsPast()
      ? ([
          {
            name: 'show_past',
            description: 'Show the past in the 3D view, from some minutes before now, as this view recorded it. get_state then answers for the moment shown, and commands are refused until back_to_now.',
            input_schema: { type: 'object', properties: { minutes_ago: { type: 'number', minimum: 0, description: 'Clock minutes before now; the oldest moment recorded if that is later.' } }, required: ['minutes_ago'], additionalProperties: false },
            effect: 'view',
          },
          { name: 'back_to_now', description: 'Leave the past and show the present again.', input_schema: none, effect: 'view' },
        ] satisfies ToolSpec[])
      : []),
    ...(countsBusy()
      ? ([
          {
            name: 'busiest_spots',
            description: 'Where it has been busy: up to three spots of the ground where the most went on, each with the site it is at and what stands next to it. Counted from what this view has watched, or from the recording it shows, which can be a short time: tell the user from when to when (from, to).',
            input_schema: {
              type: 'object',
              properties: {
                count: { type: 'string', enum: ['passes', 'minutes'], description: 'How often something came by (passes, unless said otherwise), or for how many minutes something was there.' },
                kind: { type: 'string', enum: KINDS.filter((kind) => kinds[kind].follows), description: 'Only this kind of thing; all that move if left out.' },
                site: { ...site, description: 'One site; all of them if left out.' },
              },
              additionalProperties: false,
            },
            effect: 'read',
          },
        ] satisfies ToolSpec[])
      : []),
    ...(projector ? [whatIfTool(projector, site)] : []),
  ]
}

/** The projection as a tool: one number for each lever, which are the same for every site though their ranges are not. */
function whatIfTool(projector: Projector, site: { type: string; enum: readonly string[] }): ToolSpec {
  const levers = Object.fromEntries(projector.levers(null).map((l) => [l.key, { type: 'number', description: `${l.label()}${l.unit ? ` (${l.unit(l.now)} is how it stands)` : ''}. Left out: as now.` }]))
  return {
    name: 'what_if',
    description: `Estimate what follows if some assumptions change, by running the model forward from now with and without the changes. Changes nothing in the operation. Horizon in minutes, at most ${Math.max(...projector.horizons)}. Tell the user it is an estimate and what it rests on (basis).`,
    input_schema: { type: 'object', properties: { minutes: { type: 'number', minimum: 1, maximum: Math.max(...projector.horizons) }, site: { ...site, description: 'One site; all of them if left out.' }, ...levers }, required: ['minutes'], additionalProperties: false },
    effect: 'read',
  }
}

/** Everything the view offers: looking, pointing, the operator commands, and whatever a deployment has added. */
export const tools = (): ToolSpec[] => [...viewTools(), ...domain().tools, ...[...custom.values()].map((tool) => tool.spec)]

export type { ToolResult }

/** What a deployment's own tool does: it is given checked input and the host API, and returns what the model should read. */
export type ToolHandler = (input: Record<string, unknown>, api: HostApi) => unknown | Promise<unknown>

const custom = new Map<string, { spec: ToolSpec; run: ToolHandler }>()

/**
 * Adds a tool beside the built-in ones. Its input is checked against its
 * schema before the handler runs, and whatever the handler returns (or
 * throws) is turned into an answer. A built-in tool cannot be replaced.
 */
export function addTool(spec: ToolSpec, run: ToolHandler) {
  if (!spec?.name || typeof run !== 'function') return
  if ([...viewTools(), ...domain().tools].some((tool) => tool.name === spec.name)) return
  custom.set(spec.name, { spec, run })
}

/** A projection for a model to read: where each figure starts and ends, not every reading on the way. */
const briefly = ({ basis, minutes, series }: Outcome) => ({
  basis,
  minutes: minutes[minutes.length - 1],
  figures: series.map(({ label, unit, baseline, scenario }) => {
    const round = (n: number) => Math.round(n * 10) / 10
    return { figure: label, ...(unit ? { unit } : {}), now: round(baseline[0]), asItIs: round(baseline[baseline.length - 1]), withChanges: round(scenario[scenario.length - 1]) }
  }),
})

/** Runs a tool against the host API. Never throws: a bad call is an answer too. */
export async function callTool(api: HostApi, name: string, input: unknown): Promise<ToolResult> {
  const spec = tools().find((tool) => tool.name === name)
  if (!spec) return { ok: false, error: `unknown tool: ${name}` }
  try {
    const command = domain().toCommand(name, input) as object | null
    if (command) {
      const answer = await api.command(command)
      return answer.ok ? { ok: true, result: 'accepted; the change will appear in get_state shortly' } : { ok: false, error: `rejected: ${answer.reason}` }
    }
    const a = checkInput(spec, input)
    // Read-only means read-only: an added tool that changes the yard is refused like the built-in ones.
    if (spec.effect === 'operation' && !has('actions')) return { ok: false, error: 'rejected: forbidden' }
    const handler = custom.get(name)
    if (handler) return { ok: true, result: (await handler.run(a, api)) ?? null }
    switch (name) {
      case 'get_state':
        return { ok: true, result: api.getState() }
      case 'find':
        return { ok: true, result: domain().search(a.query as string, 12, a.kind as string | undefined) }
      case 'select':
        return api.select({ kind: a.kind as string, id: a.id as string }) ? { ok: true, result: 'selected' } : { ok: false, error: `no ${a.kind} with id "${a.id}"; use find to look it up` }
      case 'clear_selection':
        api.select(null)
        return { ok: true, result: 'cleared' }
      case 'go_to_site':
        return api.goToSite(a.site as string) ? { ok: true, result: 'moved' } : { ok: false, error: 'unknown site' }
      case 'show_network':
        api.showNetwork()
        return { ok: true, result: 'showing the network' }
      case 'enter_building':
        return api.enterSite(a.site as string) ? { ok: true, result: 'inside' } : { ok: false, error: 'cannot step inside that site' }
      case 'exit_building':
        api.exitSite()
        return { ok: true, result: 'back outside' }
      case 'show_floor':
        return api.showFloor(a.site as string, (a.floor as string | undefined) ?? null) ? { ok: true, result: 'shown' } : { ok: false, error: 'no such storey' }
      case 'show_past':
        return api.startReplay(a.minutes_ago as number) ? { ok: true, result: { showing: api.getState().replaying } } : { ok: false, error: 'nothing is recorded yet' }
      case 'back_to_now':
        api.stopReplay()
        return { ok: true, result: 'showing the present' }
      case 'busiest_spots': {
        const { count: what, kind, site } = a as { count?: 'passes' | 'minutes'; kind?: string; site?: string }
        const found = await api.busiest({ what, kind, site })
        return found ? { ok: true, result: found } : { ok: false, error: 'nothing is recorded yet' }
      }
      case 'what_if': {
        const { minutes, site, ...levers } = a as { minutes: number; site?: string } & Record<string, number>
        return { ok: true, result: briefly(await api.project({ minutes, site: site ?? null, levers })) }
      }
      default:
        return { ok: false, error: `unknown tool: ${name}` }
    }
  } catch (error) {
    return { ok: false, error: error instanceof ToolInputError ? error.message : String(error) }
  }
}
