import type { Value } from './expression'
import type { EntityPatch, PoseReport, Report } from './protocol'

/**
 * Reads the reports of a system that has never heard of Lindworm. A mapping says where in its JSON each thing's id,
 * position and figures are; the rest of the program sees `EntityPatch`es. So an API or a gateway that already exists
 * is connected with a few lines of settings.
 *
 *   { "items": "data.machines", "id": "'M-' + code", … }   paths go down with dots; `*` takes every entry
 */
export interface Mapping {
  /** Where the list of things is; the whole message, without it. An object's values count as a list, their keys as `$key`. */
  items?: string
  /** Only messages, or things of the list, that say so: a path and the value, or values, it has to lead to. */
  only?: Record<string, Value | Value[]>
  /** Path of the id. `prefix` goes before it. Not needed with `tags`. */
  id?: string
  prefix?: string
  /** Path of what is true once it is there no longer: it is then taken out of the twin. */
  gone?: string
  /**
   * For a system that only tells of what is there, as one that follows people or vehicles does: seconds after which a
   * thing its messages no longer name is taken out; 0, at once. What the model lists stays.
   */
  forget?: number
  /** The type every one of them has, or where it says so. In `names`, here and of a place, a floor or a property, `*` stands for any other. */
  type?: string | { path: string; names?: Record<string, string> }
  place?: string | { path: string; names?: Record<string, string> }
  /** The storey, where the place has them. */
  floor?: string | { path: string; names?: Record<string, string> }
  /** Paths of the position, and how to turn its units into metres from the place's origin; or `lat` and `lon`. */
  pose?: PoseMapping | GeoMapping
  /** When it was measured: ms or s since 1970, or an ISO time. */
  at?: string
  properties?: Record<string, string | PropertyMapping>
  /** For a message that names one figure and gives its value: where each is. `names`: what it calls them, in the model's words. */
  property?: { name: string; value: string; names?: Record<string, string> }
  /**
   * For a system that knows nothing of things and only has a list of tags, as control systems and historians do: where a
   * message has the tag's name and its value, and what each tag is a figure of. A tag that is not listed is passed over.
   */
  tags?: { name: string; value: string; of: Record<string, TagMapping> }
}
export const MAPPING_KEYS: readonly string[] = ['items', 'only', 'id', 'prefix', 'gone', 'forget', 'type', 'place', 'floor', 'pose', 'at', 'properties', 'property', 'tags']

/** What is wrong with a mapping, each with where. */
export function mappingProblems(where: string, value: unknown): string[] {
  if (!isObject(value) || Array.isArray(value) || !(typeof value.id === 'string' || isObject(value.tags))) return [`${where}: expected a mapping, with the path of the "id" at least, or "tags"`]
  return [
    ...Object.keys(value).flatMap((key) => (MAPPING_KEYS.includes(key) ? [] : [`${where}.${key}: there is no such setting`])),
    ...(value.forget !== undefined && !(typeof value.forget === 'number' && value.forget >= 0) ? [`${where}.forget: expected seconds, 0 or more`] : []),
  ]
}

interface MotionMapping {
  /** How fast it goes, where that is said; `scale` turns it into metres a minute. */
  pace?: string | { path: string; scale?: number }
  /** Metres a position may be off: a figure, or where each says so. */
  within?: number | string
}
export interface PoseMapping extends MotionMapping {
  x: string
  z: string
  y?: string
  heading?: string
  scale?: number
  offset?: [number, number]
  flipZ?: boolean
}
/** A position on the earth, in degrees. */
export interface GeoMapping extends MotionMapping {
  lat: string
  lon: string
  y?: string
  /** Degrees clockwise from north, as a compass has them. */
  heading?: string
  /** Where the place's origin is, [latitude, longitude]. */
  origin: [number, number]
  /** Which way the plan's far side (-z) looks: degrees clockwise from north. 0: north is up on the plan. */
  north?: number
}
export interface TagMapping {
  id: string
  property: string
  type?: string
  scale?: number
  offset?: number
  names?: Record<string, Value>
}

export interface PropertyMapping {
  path: string
  scale?: number
  offset?: number
  /** Its codes, in the model's own. */
  names?: Record<string, Value>
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** What a path leads to in a message; undefined where it leads nowhere. Own keys only. */
export function dig(value: unknown, path: string): unknown {
  if (!path) return value
  let at: unknown = value
  for (const key of path.split('.')) {
    if (!isObject(at) || !Object.hasOwn(at, key)) return undefined
    at = (at as Record<string, unknown>)[key]
  }
  return at
}

const scalar = (v: unknown): Value | undefined => (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' ? v : undefined)
/** A number, also one that is written as text. */
const number = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

function time(v: unknown): number | undefined {
  const n = number(v)
  // Seconds since 1970 reach the year 5138 before they are as large as milliseconds in 1973.
  if (n !== undefined) return n < 1e11 ? n * 1000 : n
  const ms = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(ms) ? ms : undefined
}

/** What a code is called: by its own entry, else by that for any other. */
const called = <T>(names: Record<string, T>, code: Value): T | undefined => (Object.hasOwn(names, String(code)) ? names[String(code)] : Object.hasOwn(names, '*') ? names['*'] : undefined)

const named = (item: unknown, from: string | { path: string; names?: Record<string, string> } | undefined): string | undefined => {
  if (from === undefined || typeof from === 'string') return from
  const raw = scalar(dig(item, from.path))
  if (raw === undefined || raw === null) return undefined
  return from.names ? called(from.names, raw) : String(raw)
}

/** A figure as the model has it: its codes put in the model's own, its units turned into the model's. Undefined: not one. */
function reading(raw: Value | undefined, { scale, offset, names }: Pick<PropertyMapping, 'scale' | 'offset' | 'names'>): Value | undefined {
  if (raw === undefined) return undefined
  if (names) return called(names, raw)
  const n = scale === undefined && offset === undefined ? undefined : number(raw)
  return n === undefined ? raw : n * (scale ?? 1) + (offset ?? 0)
}

const RAD = Math.PI / 180
/** A point of the earth's surface (the WGS 84 ellipsoid) in metres from its centre. */
function fromCentre(lat: number, lon: number): [number, number, number] {
  const [a, e2] = [6378137, 0.00669437999014]
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const n = a / Math.sqrt(1 - e2 * sin * sin)
  return [n * cos * Math.cos(lon * RAD), n * cos * Math.sin(lon * RAD), n * (1 - e2) * sin]
}
/** Metres east and north of an origin, on the level plane that touches the earth there. */
export function onPlane([lat0, lon0]: [number, number], lat: number, lon: number): [number, number] {
  const [from, to] = [fromCentre(lat0, lon0), fromCentre(lat, lon)]
  const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const [sinLat, cosLat, sinLon, cosLon] = [Math.sin(lat0 * RAD), Math.cos(lat0 * RAD), Math.sin(lon0 * RAD), Math.cos(lon0 * RAD)]
  return [cosLon * y - sinLon * x, cosLat * z - sinLat * (cosLon * x + sinLon * y)]
}

function poseOf(item: unknown, how: PoseMapping | GeoMapping): PoseReport | undefined {
  const at = (path: string | undefined) => (path === undefined ? undefined : number(dig(item, path)))
  const from = typeof how.pace === 'string' ? { path: how.pace } : how.pace
  const [pace, within] = [at(from?.path), typeof how.within === 'number' ? how.within : at(how.within)]
  const more: Pick<PoseReport, 'pace' | 'within'> = { ...(pace === undefined ? {} : { pace: Math.abs(pace * (from!.scale ?? 1)) }), ...(within === undefined || within < 0 ? {} : { within }) }
  if ('lat' in how) {
    const [lat, lon, y, heading] = [at(how.lat), at(how.lon), at(how.y), at(how.heading)]
    if (lat === undefined || lon === undefined) return undefined
    const [east, north] = onPlane(how.origin, lat, lon)
    const [sin, cos] = [Math.sin((how.north ?? 0) * RAD), Math.cos((how.north ?? 0) * RAD)]
    // On the plan x goes right and z towards the reader; a heading of 180 is up it.
    return { x: east * cos - north * sin, z: -(north * cos + east * sin), ...(y === undefined ? {} : { y }), ...(heading === undefined ? {} : { heading: 180 - (heading - (how.north ?? 0)) }), ...more }
  }
  const { scale = 1, offset = [0, 0], flipZ } = how
  // In the unit the position is in, where each says so.
  if (typeof how.within === 'string' && more.within !== undefined) more.within *= scale
  const [x, z, y, heading] = [at(how.x), at(how.z), at(how.y), at(how.heading)]
  if (x === undefined || z === undefined) return undefined
  return { x: x * scale + offset[0], z: z * scale * (flipZ ? -1 : 1) + offset[1], ...(y === undefined ? {} : { y: y * scale }), ...(heading === undefined ? {} : { heading }), ...more }
}

/** Whether a message is of the things its mapping reads: one that is not, such as an error, says nothing of what is there. */
export const hasItems = (message: unknown, { items, id }: Mapping) =>
  items !== undefined ? isObject(dig(message, items)) : Array.isArray(message) || (id !== undefined && (scalar(dig(message, id)) ?? '') !== '')

/** The things a message tells of. One without an id is passed over; a figure that is not there is left as it was. */
export function mapMessage(message: unknown, mapping: Mapping): Report[] {
  const found = mapping.items === undefined ? message : dig(message, mapping.items)
  const items: unknown[] = Array.isArray(found) ? found : mapping.items !== undefined && isObject(found) ? Object.entries(found).map(([$key, v]) => (isObject(v) ? { $key, ...v } : { $key, value: v })) : [found]
  const out: Report[] = []
  const only = Object.entries(mapping.only ?? {}).map(([path, values]) => [path, [values].flat()] as const)
  for (const item of items) {
    if (!only.every(([path, values]) => values.includes(scalar(dig(item, path)) as Value))) continue
    if (mapping.tags) {
      const { name, value, of } = mapping.tags
      const tag = String(scalar(dig(item, name)) ?? '')
      if (!Object.hasOwn(of, tag)) continue
      const { id, type, property, ...how } = of[tag]
      const now = reading(scalar(dig(item, value)), how)
      const at = mapping.at === undefined ? undefined : time(dig(item, mapping.at))
      if (now !== undefined) out.push({ id, ...(type === undefined ? {} : { type }), properties: { [property]: now }, ...(at === undefined ? {} : { at }) })
      continue
    }
    const id = mapping.id === undefined ? undefined : scalar(dig(item, mapping.id))
    if (id === undefined || id === null || id === '') continue
    const patch: EntityPatch = { id: `${mapping.prefix ?? ''}${id}` }
    if (mapping.gone !== undefined && dig(item, mapping.gone) === true) {
      out.push({ type: 'gone', id: patch.id })
      continue
    }
    const type = named(item, mapping.type)
    if (type !== undefined) patch.type = type
    const place = named(item, mapping.place)
    if (place !== undefined) patch.place = place
    const floor = named(item, mapping.floor)
    if (floor !== undefined) patch.floor = floor
    const pose = mapping.pose && poseOf(item, mapping.pose)
    if (pose) patch.pose = pose
    const at = mapping.at === undefined ? undefined : time(dig(item, mapping.at))
    if (at !== undefined) patch.at = at
    const properties: Record<string, Value> = {}
    for (const [key, how] of Object.entries(mapping.properties ?? {})) {
      const from = typeof how === 'string' ? { path: how } : how
      const now = reading(scalar(dig(item, from.path)), from)
      if (now !== undefined) properties[key] = now
    }
    if (mapping.property) {
      const { name, value, names } = mapping.property
      const said = String(scalar(dig(item, name)) ?? '')
      const key = names ? (Object.hasOwn(names, said) ? names[said] : '') : said
      const now = scalar(dig(item, value))
      if (key && now !== undefined) properties[key] = now
    }
    if (Object.keys(properties).length) patch.properties = properties
    out.push(patch)
  }
  return out
}
