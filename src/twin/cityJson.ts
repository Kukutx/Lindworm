import type { Value } from './expression'
import { onPlane } from './mapping'
import { boxOf, inside, type Point } from './outline'
import type { Drawn, Plan } from './plan'
import { degrees, unprojectOf, type Unproject } from './crs'

/**
 * A city model in CityJSON (1.0 to 2.0, as one file or a line to each feature), as what a town is made of: the outline of
 * each building where it meets the ground, and how high it is. Of a model with roofs that is the height at which a flat one
 * would leave as much room under it, so that volumes and most shadows stay right.
 */

type Vec = [number, number, number]
interface CityObject {
  type: string
  attributes?: Record<string, unknown>
  children?: string[]
  parents?: string[]
  geometry?: { type: string; lod?: string | number; boundaries?: unknown; semantics?: { surfaces?: { type?: string }[]; values?: unknown } }[]
}
interface Part {
  CityObjects?: Record<string, CityObject>
  vertices?: Vec[]
}
interface Head extends Part {
  type?: string
  transform?: { scale: Vec; translate: Vec }
  metadata?: { referenceSystem?: string; crs?: { epsg?: number } }
}
/** A flat piece of a building's skin; its first ring goes round it, the others are cut out. */
interface Surface {
  rings: Vec[][]
  kind?: string
}

/** How many lists deep the surfaces of each kind of geometry lie. */
const DEPTH: Record<string, number> = { MultiSurface: 0, CompositeSurface: 0, Solid: 1, MultiSolid: 2, CompositeSolid: 2 }

/** Twice the area a ring takes up seen from above, more than nothing where it goes round against the clock (x east, y north). */
const turn = (ring: readonly (readonly number[])[]) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)

/** The way a flat ring faces, as long as twice its area. */
function facing(ring: readonly Vec[]): Vec {
  const n: Vec = [0, 0, 0]
  ring.forEach(([x, y, z], i) => {
    const [u, v, w] = ring[(i + 1) % ring.length]
    n[0] += (y - v) * (z + w)
    n[1] += (z - w) * (x + u)
    n[2] += (x - u) * (y + v)
  })
  return n
}

/** What a surface takes up seen from above, and how high it lies in the middle of that. */
function over({ rings }: Surface): { area: number; height: number } {
  let [area, moment] = [0, 0]
  rings.forEach((ring, k) => {
    const [x0, y0, z0] = ring[0]
    let [a, m] = [0, 0]
    for (let i = 1; i + 1 < ring.length; i++) {
      const [[x1, y1, z1], [x2, y2, z2]] = [ring[i], ring[i + 1]]
      const part = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
      a += part
      m += (part * (z0 + z1 + z2)) / 3
    }
    const sign = (a < 0 ? -1 : 1) * (k ? -1 : 1)
    area += (sign * a) / 2
    moment += (sign * m) / 2
  })
  return { area, height: area > 1e-6 ? moment / area : rings[0][0][2] }
}

/** Joins outlines that share edges into the outlines round all of them, each with what is left open in it. */
export function joined(surfaces: readonly (readonly Point[])[][]): Point[][][] {
  const key = ([x, y]: Point) => `${Math.round(x * 100)},${Math.round(y * 100)}`
  const at = new Map<string, Point>()
  for (const p of surfaces.flat(2)) if (!at.has(key(p))) at.set(key(p), [p[0], p[1]])
  /** An edge in the pieces the corners on it cut it into: a neighbour may have two where this one has a single long one. */
  const pieces = (a: string, b: string): string[] => {
    const [[ax, ay], [bx, by]] = [at.get(a)!, at.get(b)!]
    const [dx, dy, long] = [bx - ax, by - ay, Math.hypot(bx - ax, by - ay)]
    const on: [number, string][] = []
    for (const [k, [x, y]] of at) {
      const along = ((x - ax) * dx + (y - ay) * dy) / long
      if (k !== a && k !== b && along > 0 && along < long && Math.abs((x - ax) * dy - (y - ay) * dx) / long < 0.01) on.push([along, k])
    }
    return [a, ...on.sort(([a], [b]) => a - b).map(([, k]) => k), b]
  }
  /** Where one may go on from a corner, the inside on the left. */
  const from = new Map<string, Set<string>>()
  for (const rings of surfaces)
    rings.forEach((ring, k) => {
      const way = turn(ring) > 0 === (k === 0) ? ring : [...ring].reverse()
      way.forEach((p, i) => {
        const [a, b] = [key(p), key(way[(i + 1) % way.length])]
        if (a === b) return
        pieces(a, b).forEach((to, i, all) => {
          if (!i) return
          const last = all[i - 1]
          // The other way along it goes the neighbour: there is no edge between the two of them.
          if (from.get(to)?.delete(last)) return
          if (!from.has(last)) from.set(last, new Set())
          from.get(last)!.add(to)
        })
      })
    })
  const rings: Point[][] = []
  for (const [start, ways] of from)
    while (ways.size) {
      const ring = [start]
      let [last, next] = [start, [...ways][0]]
      ways.delete(next)
      while (next !== start) {
        ring.push(next)
        const [[px, py], [x, y]] = [at.get(last)!, at.get(next)!]
        const on = from.get(next)
        if (!on?.size) break
        // Where more than one leads on, the one farthest to the left, which stays with the same piece.
        const left = (to: string) => {
          const [tx, ty] = at.get(to)!
          return Math.atan2((x - px) * (ty - y) - (y - py) * (tx - x), (x - px) * (tx - x) + (y - py) * (ty - y))
        }
        const to = [...on].reduce((a, b) => (left(b) > left(a) ? b : a))
        on.delete(to)
        ;[last, next] = [next, to]
      }
      if (next === start && ring.length > 2) rings.push(ring.map((k) => at.get(k)!))
    }
  const out = rings.filter((ring) => turn(ring) > 0).map((ring) => [ring])
  for (const hole of rings.filter((ring) => turn(ring) < 0)) {
    const round = out.filter(([ring]) => inside(ring, ...hole[0]) || inside(ring, (hole[0][0] + hole[1][0]) / 2, (hole[0][1] + hole[1][1]) / 2)).sort(([a], [b]) => turn(a) - turn(b))[0]
    round?.push(hole)
  }
  return out
}

/** The surfaces of a geometry with what each is said to be. */
function surfacesOf(g: NonNullable<CityObject['geometry']>[number], vertices: readonly Vec[]): Surface[] {
  const out: Surface[] = []
  const walk = (list: unknown, values: unknown, depth: number): void => {
    if (!Array.isArray(list)) return
    list.forEach((item: unknown, i) => {
      // One value may stand for all that is under it.
      const value = Array.isArray(values) ? (values[i] as unknown) : values
      if (depth) return walk(item, value, depth - 1)
      if (!Array.isArray(item)) return
      const rings = (item as number[][]).map((ring) => (Array.isArray(ring) ? ring.map((n) => vertices[n]) : [])).filter((ring) => ring.length > 2 && ring.every(Boolean))
      if (rings.length) out.push({ rings, kind: typeof value === 'number' ? g.semantics?.surfaces?.[value]?.type : undefined })
    })
  }
  walk(g.boundaries, g.semantics?.values, DEPTH[g.type])
  return out
}

/** Where a building stands, how high its foot is and its roof on the whole; null where its form does not say. */
function formOf(surfaces: readonly Surface[]) {
  const flat = surfaces.map((s) => {
    const [x, y, z] = facing(s.rings[0])
    return { ...s, up: z / (Math.hypot(x, y, z) || 1), ...over(s) }
  })
  const said = flat.filter((s) => s.kind === 'RoofSurface' && s.area > 0.01)
  let ground = flat.filter((s) => s.kind === 'GroundSurface' && s.area > 0.01)
  if (!ground.length) {
    // Nobody says which it is: what lies level, and lowest, and is no roof.
    const level = flat.filter((s) => s.kind !== 'RoofSurface' && Math.abs(s.up) > 0.9 && s.area > 0.01)
    const lowest = Math.min(...level.map((s) => s.height))
    ground = level.filter((s) => s.height < lowest + 0.3)
  }
  // There is only its roof: it stands under that, on the foot of its walls, or on a ground this form says nothing of.
  const bare = !ground.length
  if (bare) ground = said
  if (!ground.length) return null
  const walls = bare ? flat.filter((s) => s.kind !== 'RoofSurface').flatMap((s) => s.rings.flat().map(([, , z]) => z)) : []
  const foot = walls.length ? walls.reduce((a, b) => Math.min(a, b)) : Math.min(...ground.map((s) => s.height))
  const roof = bare && !walls.length ? [] : said.length ? said : flat.filter((s) => !ground.includes(s) && Math.abs(s.up) > 0.1 && s.area > 0.01 && s.height > foot + 1 && !/Ceiling|Floor|Closure|Ground/.test(s.kind ?? ''))
  const area = roof.reduce((sum, s) => sum + s.area, 0)
  return { outlines: joined(ground.map((s) => s.rings.map((ring) => ring.map(([x, y]): Point => [x, y])))), foot, roof: area ? roof.reduce((sum, s) => sum + s.area * s.height, 0) / area : null }
}

export interface CityModelOptions {
  /** Latitude and longitude of the origin of the plan; the middle of the model, without one. */
  origin?: [number, number]
  /** The compass direction, in degrees, that the plan's far side looks in. */
  north?: number
  /** Where that origin is in the model's own coordinates, for a system of them that is not known here: metres, y to the north. */
  at?: Point
}

const lines = (text: string): Head[] => {
  try {
    return [JSON.parse(text) as Head]
  } catch (error) {
    const rows = text.split('\n').filter((row) => row.trim())
    if (rows.length < 2) throw error
    return rows.map((row) => JSON.parse(row) as Head)
  }
}
/** Whether a file is a city model. */
export function isCityJson(text: string): boolean {
  if (!/"type"\s*:\s*"CityJSON"/.test(text)) return false
  // Something in a drawing may be called that as well: what counts is the file, or its first line where each is one.
  const all = text.trimStart()
  for (const head of [all.slice(0, all.indexOf('\n')), all])
    try {
      return (JSON.parse(head) as Head).type === 'CityJSON'
    } catch {
      // Not the whole of it.
    }
  return false
}

/** Degrees as metres from a point, and back: whatever is measured of a building is in metres. */
function metres([lon, lat]: Vec): { to(v: Vec): Vec; back: Unproject } {
  const [down, across] = [(Math.PI / 180) * 6371000, (Math.PI / 180) * 6371000 * Math.cos((lat * Math.PI) / 180)]
  return { to: ([x, y, z]) => [(x - lon) * across, (y - lat) * down, z], back: (x, y) => [lat + y / down, lon + x / across] }
}

/** The buildings of a city model, each with its `height` in metres and what the model says of it. */
export function readCityJson(text: string, { origin, north = 0, at }: CityModelOptions = {}): Plan {
  const [head, ...features] = lines(text)
  if (head?.type !== 'CityJSON') throw new Error('this is no CityJSON: its "type" is not that')
  const { scale = [1, 1, 1], translate = [0, 0, 0] } = head.transform ?? {}
  const system = head.metadata?.referenceSystem ?? (head.metadata?.crs?.epsg ? `EPSG:${head.metadata.crs.epsg}` : '')
  const named = at ? undefined : unprojectOf(system)
  if (!at && !named) throw new Error(`its coordinates are in ${system ? `"${system}"` : 'a system it does not name'}, which is not known here: say where the origin lies in them`)
  const left = new Map<string, number>()
  const pass = (what: string) => void left.set(what, (left.get(what) ?? 0) + 1)
  const found: { name: string; outline: Point[][]; properties: Record<string, Value> }[] = []

  const real = (v: Vec) => v.map((n, i) => n * scale[i] + translate[i]) as Vec
  const first = [head, ...features].find(({ vertices }) => vertices?.length)?.vertices?.[0]
  const local = named === degrees && first ? metres(real(first)) : null
  const unproject = local?.back ?? named

  for (const { CityObjects: objects = {}, vertices: packed = [] } of [head, ...features]) {
    const vertices = packed.map((v) => (local ? local.to(real(v)) : real(v)))
    const forms = new Map<string, NonNullable<ReturnType<typeof formOf>>>()
    for (const [id, object] of Object.entries(objects)) {
      if (object.type !== 'Building' && object.type !== 'BuildingPart') {
        if (!object.parents?.length) pass(object.type)
        continue
      }
      // The most detailed form that says how high it is, else one that says at least where it stands.
      const all = [...(object.geometry ?? [])].filter((g) => g.type in DEPTH).sort((a, b) => Number(b.lod ?? 0) - Number(a.lod ?? 0))
      let best: ReturnType<typeof formOf> = null
      for (const g of all) {
        const form = formOf(surfacesOf(g, vertices))
        if (form && (!best || form.roof !== null)) best = form
        if (best && best.roof !== null) break
      }
      if (best) forms.set(id, best)
      else if (!object.children?.length) pass(`${object.type} without a form that can be used`)
    }
    for (const [id, object] of Object.entries(objects)) {
      if (object.type !== 'Building') continue
      const parts = (object.children ?? []).filter((child) => forms.has(child))
      const pieces = parts.length ? parts : forms.has(id) ? [id] : []
      if (!pieces.length) continue
      // Its parts stand on one ground: one on a slope, or on top of another, is as high as it rises over the lowest of them.
      const foot = Math.min(...pieces.map((piece) => forms.get(piece)!.foot))
      const bulk = (piece: string) => forms.get(piece)!.outlines.reduce((sum, [ring]) => sum + turn(ring), 0) * ((forms.get(piece)!.roof ?? foot) - foot)
      const main = pieces.reduce((a, b) => (bulk(b) > bulk(a) ? b : a))
      for (const piece of pieces) {
        const { outlines, roof } = forms.get(piece)!
        const plain = Object.fromEntries(Object.entries({ ...object.attributes, ...objects[piece].attributes }).filter((e): e is [string, Value] => ['string', 'number', 'boolean'].includes(typeof e[1])))
        const { name, height: _height, ...others } = plain
        const measured = plain.measuredHeight
        const height = roof !== null ? roof - foot : typeof measured === 'number' && measured > 0 ? measured : undefined
        outlines.forEach((outline, i) => {
          const properties = { ...others, ...(height === undefined ? {} : { height: Math.round(height * 100) / 100 }), ...(typeof plain.storeysAboveGround === 'number' ? { num_floors: plain.storeysAboveGround } : {}) }
          // Called by its name once, by its largest piece.
          found.push({ name: piece, outline, properties: name !== undefined && piece === main && !i ? { ...properties, name } : properties })
        })
      }
    }
  }
  if (!found.length) throw new Error('there is no building in it')
  const lay = (() => {
    const [sin, cos] = [Math.sin((north * Math.PI) / 180), Math.cos((north * Math.PI) / 180)]
    const turned = (east: number, up: number): Point => [east * cos - up * sin, -(up * cos + east * sin)]
    if (!unproject) return ([x, y]: Point) => turned(x - at![0], y - at![1])
    const middle = origin ?? unproject(...boxOf(found.flatMap(({ outline }) => outline[0])).middle)
    return ([x, y]: Point) => turned(...onPlane(middle, ...unproject(x, y)))
  })()
  const drawn = found.map(({ name, outline: [ring, ...holes], properties }): Drawn => ({ layer: '', name, points: ring.map(lay), closed: true, ...(holes.length ? { holes: holes.map((hole) => hole.map(lay)) } : {}), properties }))
  return { drawn, left: [...left].map(([what, n]) => `${what} (${n})`) }
}
