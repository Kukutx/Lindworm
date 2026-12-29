import type { Value } from './expression'
import type { EntityPatch } from './protocol'

/**
 * Reads the reports of a system that has never heard of WareTrack. A mapping says where in its JSON each thing's id,
 * position and figures are; the rest of the program sees `EntityPatch`es. So an API or a gateway that already exists
 * is connected with a few lines of settings.
 *
 *   { "items": "data.machines", "id": "'M-' + code", … }   paths go down with dots; `*` takes every entry
 */
export interface Mapping {
  /** Where the list of things is; the whole message, without it. An object's values count as a list, their keys as `$key`. */
  items?: string
  /** Path of the id. `prefix` goes before it. */
  id: string
  prefix?: string
  /** The type every one of them has, or where it says so. */
  type?: string | { path: string; names?: Record<string, string> }
  place?: string | { path: string; names?: Record<string, string> }
  /** Paths of the position, and how to turn its units into metres from the place's origin. */
  pose?: { x: string; z: string; y?: string; heading?: string; scale?: number; offset?: [number, number]; flipZ?: boolean }
  /** When it was measured: ms or s since 1970, or an ISO time. */
  at?: string
  properties?: Record<string, string | PropertyMapping>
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

const named = (item: unknown, from: string | { path: string; names?: Record<string, string> } | undefined): string | undefined => {
  if (from === undefined || typeof from === 'string') return from
  const raw = scalar(dig(item, from.path))
  if (raw === undefined || raw === null) return undefined
  return from.names ? (Object.hasOwn(from.names, String(raw)) ? from.names[String(raw)] : undefined) : String(raw)
}

/** The things a message tells of. One without an id is passed over; a figure that is not there is left as it was. */
export function mapMessage(message: unknown, mapping: Mapping): EntityPatch[] {
  const found = mapping.items === undefined ? message : dig(message, mapping.items)
  const items: unknown[] = Array.isArray(found) ? found : mapping.items !== undefined && isObject(found) ? Object.entries(found).map(([$key, v]) => (isObject(v) ? { $key, ...v } : { $key, value: v })) : [found]
  const out: EntityPatch[] = []
  for (const item of items) {
    const id = scalar(dig(item, mapping.id))
    if (id === undefined || id === null || id === '') continue
    const patch: EntityPatch = { id: `${mapping.prefix ?? ''}${id}` }
    const type = named(item, mapping.type)
    if (type !== undefined) patch.type = type
    const place = named(item, mapping.place)
    if (place !== undefined) patch.place = place
    if (mapping.pose) {
      const { x: px, z: pz, y: py, heading: ph, scale = 1, offset = [0, 0], flipZ } = mapping.pose
      const [x, z] = [number(dig(item, px)), number(dig(item, pz))]
      if (x !== undefined && z !== undefined) {
        const y = py === undefined ? undefined : number(dig(item, py))
        const heading = ph === undefined ? undefined : number(dig(item, ph))
        patch.pose = { x: x * scale + offset[0], z: z * scale * (flipZ ? -1 : 1) + offset[1], ...(y === undefined ? {} : { y: y * scale }), ...(heading === undefined ? {} : { heading }) }
      }
    }
    const at = mapping.at === undefined ? undefined : time(dig(item, mapping.at))
    if (at !== undefined) patch.at = at
    const properties: Record<string, Value> = {}
    for (const [key, how] of Object.entries(mapping.properties ?? {})) {
      const { path, scale, offset, names } = typeof how === 'string' ? ({ path: how } as PropertyMapping) : how
      const raw = scalar(dig(item, path))
      if (raw === undefined) continue
      if (names) {
        if (Object.hasOwn(names, String(raw))) properties[key] = names[String(raw)]
        continue
      }
      const n = scale === undefined && offset === undefined ? undefined : number(raw)
      properties[key] = n === undefined ? raw : n * (scale ?? 1) + (offset ?? 0)
    }
    if (Object.keys(properties).length) patch.properties = properties
    out.push(patch)
  }
  return out
}
