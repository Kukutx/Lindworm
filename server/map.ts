import type { Memory } from '../src/twin/memory'
import { TONES, type Tone, type TwinModel } from '../src/twin/model'
import { footprintOf } from '../src/twin/space'
import type { Entity, TwinState } from '../src/twin/state'

/**
 * A twin from above, as plain data: the places, what stands on them and how it is. For whatever draws a plan and has
 * neither the model nor its formulas, such as the one shown in a conversation (`mapView/`). In metres of the whole site,
 * x to the right and z towards the reader.
 */
export interface TwinMap {
  title: string
  /** HH:MM, where the gateway is. */
  clock: string
  /** The model's own formulas run it: a demo, and nothing real. */
  simulated: boolean
  places: { id: string; name: string; x: number; z: number; w: number; d: number; floors?: { id: string; name: string }[]; zones?: { x: number; z: number; w: number; d: number; label?: string; floor?: string }[] }[]
  /** What each type is called. */
  types: Record<string, string>
  things: Mapped[]
  /** How many more there are than are listed. */
  more?: number
  alerts: { thing: string; severity: string; text: string }[]
  /** The one asked for, with what is known of it. */
  about?: { id: string; label: string; state: string | null; readings: { label: string; text: string | null }[] }
}
export interface Mapped {
  id: string
  type: string
  place: string | null
  floor?: string
  /** The corners of the ground it takes up: x and z of each, one after the other. */
  shape: number[]
  /** Null where it has no state, or nobody has reported one. */
  tone: Tone | null
  state: string | null
  /** False until something has been heard of it: it is drawn where the model puts it. */
  known: boolean
}

/** Most things one map lists: enough for a plan the size of a page, and little enough to be asked for every few seconds. */
export const MAPPED = 1000

const round = (n: number) => Math.round(n * 100) / 100

export interface MapAsked {
  place?: string
  thing?: string
}

export function mapOf(
  { model, state, memory, told }: { model: TwinModel; state: TwinState; memory: Memory; told(e: Entity): boolean },
  { place, thing }: MapAsked,
  said: { clock: string; simulated: boolean; alert(rule: string, e: Entity): string },
): TwinMap {
  const places = model.places.filter((p) => place === undefined || p.id === place)
  const origins = new Map(model.places.map((p) => [p.id, p.origin]))
  const here = [...state.entities.values()].filter((e) => place === undefined || e.place === place)
  const found = memory.findings.filter(({ entity }) => state.entities.has(entity.id) && (place === undefined || entity.place === place))
  const urgent = new Set(found.map(({ entity }) => entity.id))
  if (thing !== undefined) urgent.add(thing)
  // Where there are too many, what asks for somebody is not among those left out.
  const listed = here.length <= MAPPED ? here : [...here.filter((e) => urgent.has(e.id)), ...here.filter((e) => !urgent.has(e.id))].slice(0, MAPPED)
  const statusOf = (e: Entity) => {
    const now = told(e) ? state.statusOf(e) : null
    return now === null ? undefined : state.typeOf(e.type)?.status?.states[now]
  }
  const picked = thing === undefined ? undefined : state.entities.get(thing)

  return {
    title: model.title,
    clock: said.clock,
    simulated: said.simulated,
    places: places.map((p) => {
      const [x, z] = p.origin
      const onFloor = (p.floors ?? []).flatMap((f) => (f.zones ?? []).map((zone) => ({ ...zone, floor: f.id })))
      const zones = [...(p.zones ?? []), ...onFloor].map((zone) => ({ x: x + zone.at[0], z: z + zone.at[1], w: zone.size[0], d: zone.size[1], ...(zone.label ? { label: zone.label } : {}), ...('floor' in zone ? { floor: zone.floor as string } : {}) }))
      return { id: p.id, name: p.name, x, z, w: p.size[0], d: p.size[1], ...(p.floors?.length ? { floors: p.floors.map(({ id, name }) => ({ id, name })) } : {}), ...(zones.length ? { zones } : {}) }
    }),
    types: Object.fromEntries([...new Set(listed.map((e) => e.type))].map((type) => [type, state.typeOf(type)?.label ?? type])),
    things: listed.map((e) => {
      const [x, z] = (e.place !== null && origins.get(e.place)) || [0, 0]
      const { rings } = footprintOf(e.id, { x: e.x + x, z: e.z + z, heading: e.heading }, state.sizeOf(e), state.outlineOf(e))
      const now = statusOf(e)
      return { id: e.id, type: e.type, place: e.place, ...(e.floor === null ? {} : { floor: e.floor }), shape: Array.from(rings[0], round), tone: now && TONES.includes(now.tone) ? now.tone : null, state: now?.label ?? null, known: told(e) }
    }),
    ...(here.length > listed.length ? { more: here.length - listed.length } : {}),
    alerts: found.map(({ rule, entity }) => ({ thing: entity.id, severity: rule.severity, text: said.alert(rule.text, entity) })),
    ...(picked
      ? {
          about: {
            id: picked.id,
            label: state.typeOf(picked.type)?.label ?? picked.type,
            state: statusOf(picked)?.label ?? null,
            readings: Object.entries(state.typeOf(picked.type)?.properties ?? {})
              .filter(([, p]) => !p.hidden)
              .map(([key, p]) => ({ label: p.label, text: wordsOf(picked.properties[key] ?? null, p) })),
          },
        }
      : {}),
  }
}

/** A reading as a person reads it; null where there is none. */
function wordsOf(value: unknown, { unit, decimals, names }: { unit?: string; decimals?: number; names?: Record<string, string> }): string | null {
  if (value === null || value === undefined) return null
  if (names && Object.hasOwn(names, String(value))) return names[String(value)]
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  const text = typeof value === 'number' ? String(Number(value.toFixed(decimals ?? 1))) : String(value)
  return unit ? `${text}${unit === '%' ? '' : ' '}${unit}` : text
}
