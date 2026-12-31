import { planOf, type Anchor } from './anchor'
import { boxOf, inside, simplified, type Point } from './outline'
import type { Drawn } from './plan'
import { Relief, makeRelief, type ReliefFile } from './relief'

export { planOf, type Anchor } from './anchor'

/**
 * A town as it stands around a model's things: its buildings, streets, water, green and trees, as open map data has them.
 * None of it is a thing with a state, a card or a list, so there may be tens of thousands of them: they are kept as
 * whole numbers in a file of their own beside the model, which a view fetches once it is up.
 *
 * A file is made from maps with `npm run town` (server/town.ts, docs/MODELS.md).
 */
export interface TownFile {
  /** Which form of file this is. A later one is refused rather than half understood. */
  form: 1
  title: string
  /** Who drew the map it is made of: shown wherever the town is. */
  credit: string
  /** Where they say on what terms it may be used. */
  link?: string
  /** The licence its data is under, by its SPDX name. */
  licence?: string
  /** Latitude and longitude of its own origin, and the compass direction its far side looks in. */
  origin: [number, number]
  north?: number
  /** Metres in one step of its numbers. */
  unit: number
  /** Each building: height, height its foot is at, how its height is known (`HEIGHTS`), what it is (`BUILDINGS`), its outline and its courtyards. */
  buildings: [number, number, number, number, ...number[][]][]
  /** What some are called, by their place in the list. */
  names?: Record<string, string>
  /** Each way: what it is (`WAYS`), its width, its points. */
  ways?: [number, number, number[]][]
  /** Each piece of ground: what it is (`GROUNDS`), its outline and what is cut out of it. */
  grounds?: [number, ...number[][]][]
  /** Where trees stand: each from the one before. */
  trees?: number[]
  /** How high the ground is (`twin/relief.ts`); level, without it. */
  relief?: ReliefFile
}

/** How a height is known: measured by whoever drew the map, worked out from its storeys, or a guess where neither is said. */
export const HEIGHTS = ['measured', 'storeys', 'guessed'] as const
export const BUILDINGS = ['house', 'monument', 'hall'] as const
export const WAYS = ['main', 'street', 'walk', 'rail'] as const
export const GROUNDS = ['green', 'sport', 'square', 'water'] as const
type Of<T extends readonly string[]> = T[number]

export interface TownBuilding {
  height: number
  foot: number
  known: Of<typeof HEIGHTS>
  kind: Of<typeof BUILDINGS>
  outline: Point[]
  holes: Point[][]
  name?: string
  /** How high the ground is at its middle, which its height and its foot are told from, and how much lower that is at its lowest corner; both 0 where they are not there. */
  ground?: number
  sunk?: number
}
export interface TownWay {
  kind: Of<typeof WAYS>
  width: number
  points: Point[]
}
export interface TownGround {
  kind: Of<typeof GROUNDS>
  outline: Point[]
  holes: Point[][]
}
/** A town in metres, on the plan of the model it stands around. */
export interface Town {
  title: string
  credit: string
  link?: string
  licence?: string
  buildings: TownBuilding[]
  ways: TownWay[]
  grounds: TownGround[]
  trees: Point[]
  relief?: Relief
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Points as whole steps, each from the one before. */
export const packed = (points: readonly Point[], unit: number): number[] => {
  let [px, pz] = [0, 0]
  return points.flatMap(([x, z]) => {
    const [sx, sz] = [Math.round(x / unit), Math.round(z / unit)]
    const step = [sx - px, sz - pz]
    ;[px, pz] = [sx, sz]
    return step
  })
}

/** Stands a building on the ground: level at its middle, its walls down to where that is lowest. */
export function stood<B extends TownBuilding>(building: B, relief: Relief | undefined): B {
  if (!relief) return building
  const ground = relief.at(...boxOf(building.outline).middle)
  const lowest = building.outline.reduce((least, [x, z]) => Math.min(least, relief.at(x, z)), ground)
  return { ...building, ground, sunk: ground - lowest }
}

/**
 * Reads a town's file, laid on the plan of a model whose origin is at `anchor`; on its own, without one. A square of a
 * larger one stands on the `land` of that. Throws with what is wrong.
 */
export function readTown(value: unknown, anchor?: Anchor, land?: Relief): Town {
  if (!isObject(value) || !Array.isArray(value.buildings)) throw new Error('this is no town file: it has no "buildings"')
  if (value.form !== 1) throw new Error(`this program reads town files of form 1, not ${String(value.form)}`)
  const file = value as unknown as TownFile
  if (!(Number.isFinite(file.unit) && file.unit > 0)) throw new Error('"unit" is no length')
  if (!(Array.isArray(file.origin) && file.origin.length === 2 && file.origin.every(Number.isFinite))) throw new Error('"origin" is no latitude and longitude')
  const lay = planOf(file, anchor)
  const points = (list: unknown, where: string): Point[] => {
    if (!Array.isArray(list) || list.length % 2 || !list.every(Number.isFinite)) throw new Error(`${where}: expected pairs of numbers`)
    const out: Point[] = []
    let [x, z] = [0, 0]
    for (let i = 0; i < list.length; i += 2) {
      x += list[i]
      z += list[i + 1]
      out.push(lay(x * file.unit, z * file.unit))
    }
    return out
  }
  const kind = <T extends readonly string[]>(names: T, index: unknown, where: string): Of<T> => {
    const name = names[index as number]
    if (name === undefined) throw new Error(`${where}: there is no kind ${String(index)}`)
    return name
  }
  const each = <T>(list: unknown, name: string, read: (row: unknown[], where: string, i: number) => T): T[] => {
    if (list === undefined) return []
    if (!Array.isArray(list)) throw new Error(`"${name}" is no list`)
    return list.map((row, i) => {
      if (!Array.isArray(row)) throw new Error(`${name}[${i}] is no list`)
      return read(row, `${name}[${i}]`, i)
    })
  }
  const metres = (n: unknown, where: string) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${where}: expected a number`)
    return n * file.unit
  }
  const names = isObject(file.names) ? file.names : {}
  const relief = land ?? (file.relief && new Relief(file.relief, file, anchor))
  return {
    title: String(file.title ?? ''),
    credit: String(file.credit ?? ''),
    ...(/^https:\/\//.test(String(file.link)) ? { link: String(file.link) } : {}),
    ...(file.licence ? { licence: String(file.licence) } : {}),
    buildings: each(file.buildings, 'buildings', ([height, foot, known, what, outline, ...holes], where, i) => stood({
      height: metres(height, where),
      foot: metres(foot, where),
      known: kind(HEIGHTS, known, where),
      kind: kind(BUILDINGS, what, where),
      outline: points(outline, where),
      holes: holes.map((hole) => points(hole, where)),
      ...(Object.hasOwn(names, i) ? { name: String(names[i]) } : {}),
    }, relief)),
    ways: each(file.ways, 'ways', ([what, width, line], where) => ({ kind: kind(WAYS, what, where), width: metres(width, where), points: points(line, where) })),
    grounds: each(file.grounds, 'grounds', ([what, outline, ...holes], where) => ({ kind: kind(GROUNDS, what, where), outline: points(outline, where), holes: holes.map((hole) => points(hole, where)) })),
    trees: file.trees === undefined ? [] : points(file.trees, 'trees'),
    ...(relief && { relief }),
  }
}

/* ---------------------------------------------------------------- */
/*  Making one                                                        */
/* ---------------------------------------------------------------- */
/** Shapes of maps laid on one plan (`readGeoJson` with one origin for all), by what they are. */
export interface TownMaps {
  buildings: readonly Drawn[]
  /** Another map of the same buildings, such as an open one beside a city's survey: it says what they are called, what they are, and how high where the first does not. */
  names?: readonly Drawn[]
  /** Pieces of buildings with heights of their own; the buildings they are pieces of make way for them (`has_parts`). */
  parts?: readonly Drawn[]
  ways?: readonly Drawn[]
  grounds?: readonly Drawn[]
  trees?: readonly Drawn[]
  /** The outlines the town is to stay in, such as those of a municipality's districts. */
  bounds?: readonly Drawn[]
  /** Points and contours whose height over the sea is known. */
  relief?: readonly Drawn[]
}
export interface TownOptions {
  title: string
  credit: string
  link?: string
  licence?: string
  origin: [number, number]
  north?: number
  /** Only what lies within so many metres of the origin. */
  radius?: number
  /** Metres one step of the file's numbers stands for: 0.1 unless said. */
  unit?: number
  /** Height of a building nobody says anything about, and of a storey. */
  height?: number
  storey?: number
  /** Buildings smaller than this, in square metres, are left out. */
  least?: number
  /** Metres between two heights of the ground, and the property that says them where it has a name of its own. */
  reliefCell?: number
  reliefKey?: string
}

const MONUMENTS = new Set(['church', 'cathedral', 'chapel', 'monastery', 'basilica', 'mosque', 'synagogue', 'temple', 'religious', 'castle', 'tower', 'monument', 'palace'])
const HALLS = new Set(['industrial', 'warehouse', 'hangar', 'factory', 'manufacture', 'supermarket', 'retail', 'train_station', 'transportation', 'sports_centre', 'sports_hall', 'stadium', 'roof', 'parking', 'garages', 'greenhouse'])
/** What a road or a railway is drawn as, and how wide it is where nobody says. */
const ROADS: Record<string, [Of<typeof WAYS>, number]> = {
  motorway: ['main', 14],
  trunk: ['main', 13],
  primary: ['main', 12],
  secondary: ['main', 10],
  tertiary: ['main', 8],
  residential: ['street', 6],
  unclassified: ['street', 6],
  living_street: ['street', 5],
  service: ['street', 3.6],
  pedestrian: ['walk', 5],
  footway: ['walk', 2],
  path: ['walk', 1.8],
  steps: ['walk', 2.4],
  cycleway: ['walk', 2.4],
  standard_gauge: ['rail', 2.6],
  rail: ['rail', 2.6],
  tram: ['rail', 2.4],
  light_rail: ['rail', 2.4],
}
const GREEN = new Set(['grass', 'garden', 'park', 'cemetery', 'forest', 'wood', 'meadow', 'scrub', 'orchard', 'vineyard', 'flowerbed', 'recreation_ground', 'village_green', 'nature_reserve', 'dog_park', 'grassland', 'allotments', 'golf_course'])
const SPORT = new Set(['pitch', 'playground', 'track', 'stadium'])
const SQUARE = new Set(['pedestrian', 'plaza', 'square', 'marketplace'])
const WATER = new Set(['water', 'river', 'canal', 'lake', 'pond', 'reservoir', 'basin', 'stream', 'sea', 'ocean', 'fountain', 'swimming_pool', 'human_made'])

const number = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v.replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : undefined
}
/** The first of these properties that says anything: open maps name the same thing differently. */
const said = ({ properties }: Drawn, ...keys: string[]) => keys.map((key) => properties[key]).find((v) => v !== undefined && v !== null && v !== '' && v !== 'yes')
const inTunnel = ({ properties: { tunnel } }: Drawn) => !!tunnel && tunnel !== 'no'
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

/** An outline cut to a circle about the origin: to the many-sided figure that stands for it. */
function cut(outline: readonly Point[], radius: number): Point[] {
  const SIDES = 72
  let shape = [...outline]
  if (shape.every(([x, z]) => Math.hypot(x, z) <= radius * Math.cos(Math.PI / SIDES))) return shape
  const reach = radius * Math.cos(Math.PI / SIDES)
  for (let k = 0; k < SIDES && shape.length; k++) {
    const a = (k / SIDES) * Math.PI * 2
    const off = ([x, z]: Point) => x * Math.cos(a) + z * Math.sin(a) - reach
    shape = shape.flatMap((p, i): Point[] => {
      const q = shape[(i + 1) % shape.length]
      const [dp, dq] = [off(p), off(q)]
      const at = dp / (dp - dq)
      const met: Point[] = dp > 0 !== dq > 0 ? [[p[0] + (q[0] - p[0]) * at, p[1] + (q[1] - p[1]) * at]] : []
      return dp > 0 ? met : [p, ...met]
    })
  }
  return shape
}

/** The stretches of a line that lie within a circle about the origin. */
function cutLine(line: readonly Point[], radius: number): Point[][] {
  const out: Point[][] = []
  let now: Point[] = []
  const close = () => {
    if (now.length > 1) out.push(now)
    now = []
  }
  line.forEach((p, i) => {
    const within = Math.hypot(...p) <= radius
    const before = line[i - 1]
    if (before) {
      const [dx, dz] = [p[0] - before[0], p[1] - before[1]]
      const [a, b, c] = [dx * dx + dz * dz, before[0] * dx + before[1] * dz, before[0] ** 2 + before[1] ** 2 - radius ** 2]
      const root = b * b - a * c
      if (a > 0 && root > 0) {
        for (const t of [(-b - Math.sqrt(root)) / a, (-b + Math.sqrt(root)) / a]) {
          if (t <= 0 || t >= 1) continue
          const met: Point = [before[0] + dx * t, before[1] + dz * t]
          now.push(met)
          if (now.length > 1) close()
        }
      }
    }
    if (within) now.push(p)
    else close()
  })
  close()
  return out
}

/** The stretches of a line that lie in one of some outlines, up to where it crosses their edges. */
function cutTo(bounds: readonly Drawn[], within: (at: Point) => boolean): (line: readonly Point[]) => Point[][] {
  const CELL = 60
  const cell = (n: number) => Math.floor(n / CELL)
  /** The edges that may lie in each cell of a grid: a municipality's have thousands of corners. */
  const edges = new Map<string, [Point, Point][]>()
  const over = (a: Point, b: Point, each: (key: string) => void) => {
    for (let i = cell(Math.min(a[0], b[0])); i <= cell(Math.max(a[0], b[0])); i++) for (let k = cell(Math.min(a[1], b[1])); k <= cell(Math.max(a[1], b[1])); k++) each(`${i},${k}`)
  }
  for (const ring of bounds.flatMap((d) => [d.points, ...(d.holes ?? [])]))
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      over(a, b, (key) => void (edges.get(key)?.push([a, b]) ?? edges.set(key, [[a, b]])))
    })
  /** How far along from a to b it crosses an edge, from 0 to 1, in order. */
  const met = (a: Point, b: Point) => {
    const found = new Set<number>()
    over(a, b, (key) => {
      for (const [p, q] of edges.get(key) ?? []) {
        const [dx, dz, ex, ez] = [b[0] - a[0], b[1] - a[1], q[0] - p[0], q[1] - p[1]]
        const across = dx * ez - dz * ex
        if (!across) continue
        const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / across
        const u = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / across
        if (t > 0 && t < 1 && u >= 0 && u <= 1) found.add(t)
      }
    })
    return [...found].sort((x, y) => x - y)
  }
  return (line) => {
    const out: Point[][] = []
    let now: Point[] = []
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]]
      const at = (t: number): Point => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      const steps = [0, ...met(a, b), 1]
      for (let k = 1; k < steps.length; k++) {
        // Between two crossings all of it is on one side: an edge two outlines share is crossed and nothing ends there.
        if (within(at((steps[k - 1] + steps[k]) / 2))) {
          if (!now.length) now.push(at(steps[k - 1]))
          now.push(at(steps[k]))
        } else if (now.length) {
          out.push(now)
          now = []
        }
      }
    }
    if (now.length) out.push(now)
    return out
  }
}

export const areaOf = (ring: readonly Point[]) => Math.abs(ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - z * ring[(i + 1) % ring.length][0], 0)) / 2

/** A point that is surely inside an outline and in none of its courtyards: the middle of the widest stretch of it along a line through its middle. */
function within({ points, holes = [] }: Drawn): Point {
  const z = boxOf(points).middle[1] + 0.0137
  const met = [points, ...holes]
    .flatMap((ring) => ring.flatMap(([x0, z0], i) => {
      const [x1, z1] = ring[(i + 1) % ring.length]
      return z0 > z !== z1 > z ? [x0 + ((z - z0) / (z1 - z0)) * (x1 - x0)] : []
    }))
    .sort((a, b) => a - b)
  let best: Point = boxOf(points).middle
  let wide = 0
  for (let i = 0; i + 1 < met.length; i += 2) {
    if (met[i + 1] - met[i] <= wide) continue
    wide = met[i + 1] - met[i]
    best = [(met[i] + met[i + 1]) / 2, z]
  }
  return best
}

/** What says how high something is. */
const HIGH = ['height', 'building:height', 'num_floors', 'building:levels']
/**
 * A building with what another map says of it where its own says nothing: a height of 0 is one nobody has measured. How high
 * it is only where the two are about as large: a shed in a courtyard is not as high as the block the other map has there.
 */
function joinedTo(piece: Drawn, area: number, found: Drawn): Drawn {
  const alike = area > areaOf(found.points) / 2
  const says = ([key, v]: [string, unknown]) => v !== null && v !== undefined && !(HIGH.includes(key) && !(number(v)! > 0))
  return { ...piece, properties: { ...Object.fromEntries(Object.entries(found.properties).filter(([key]) => alike || !HIGH.includes(key))), ...Object.fromEntries(Object.entries(piece.properties).filter(says)) } }
}

/** Finds the outline of a map that a point is in. */
function overlay(drawn: readonly Drawn[]): (at: Point) => Drawn | undefined {
  const CELL = 60
  const cells = new Map<string, Drawn[]>()
  const cell = (n: number) => Math.floor(n / CELL)
  for (const d of drawn) {
    if (!d.closed || d.points.length < 3) continue
    const xs = d.points.map((p) => p[0])
    const zs = d.points.map((p) => p[1])
    for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i++) {
      for (let k = cell(Math.min(...zs)); k <= cell(Math.max(...zs)); k++) cells.set(`${i},${k}`, [...(cells.get(`${i},${k}`) ?? []), d])
    }
  }
  return ([x, z]) => cells.get(`${cell(x)},${cell(z)}`)?.find((d) => inside(d.points, x, z) && !d.holes?.some((hole) => inside(hole, x, z)))
}

/** A ring as the file keeps it: without corners that say nothing, or null where nothing is left of it. */
export function ringOf(ring: readonly Point[], within: number, unit: number): number[] | null {
  // Halved, so that where it happens to begin is not kept for that alone.
  const half = ring.length >> 1
  const slim = simplified([...ring.slice(half), ...ring.slice(0, half), ring[half]], within).slice(0, -1)
  const steps = packed(slim, unit)
  const corners = slim.filter((_, i) => i === 0 || steps[i * 2] !== 0 || steps[i * 2 + 1] !== 0)
  return corners.length < 3 || areaOf(corners) < unit ? null : packed(corners, unit)
}

/** Makes a town's file of open maps. */
export function makeTown(maps: TownMaps, { title, credit, link, licence, origin, north, radius = Infinity, unit = 0.1, height = 9, storey = 3.2, least = 10, reliefCell, reliefKey }: TownOptions): TownFile {
  const bounds = maps.bounds && overlay(maps.bounds)
  const bounded = (at: Point) => !bounds || !!bounds(at)
  const cutToBounds = maps.bounds && cutTo(maps.bounds, bounded)
  const here = (points: readonly Point[]) => Math.hypot(...boxOf(points).middle) <= radius && bounded(boxOf(points).middle)
  // Near things near each other in the file, which packs the better for it, and is drawn a piece at a time.
  const byPlace = <T extends { points: Point[] }>(list: readonly T[]) => {
    const key = ({ points }: T) => {
      const [x, z] = boxOf(points).middle
      const row = Math.floor(z / 100)
      return row * 1e5 + (row % 2 ? -x : x)
    }
    return list.map((item) => [key(item), item] as const).sort(([a], [b]) => a - b).map(([, item]) => item)
  }
  /** What is cut out of an outline, but for what is too small to be seen. */
  const ringsOf = (holes: readonly Point[][] = [], over: number, within: number) => holes.filter((hole) => areaOf(hole) > over).flatMap((hole) => [ringOf(hole, within, unit)].filter((ring) => ring !== null))
  const names: Record<string, string> = {}
  const other = overlay(maps.names ?? [])
  const parts = (maps.parts ?? []).filter((d) => d.closed && d.points.length > 2)
  const buildings: TownFile['buildings'] = []
  const whole = maps.buildings.filter((d) => {
    if (!d.closed || d.points.length < 3 || d.properties.is_underground === true || !here(d.points)) return false
    // A building drawn in pieces is its pieces, where the map given has them.
    return !(d.properties.has_parts === true && parts.some((p) => inside(d.points, ...boxOf(p.points).middle)))
  })
  /** The bulk of each building of the other map, which has its name: of a tower with a porch round it, the tower. */
  const called = new Map<Drawn, { volume: number; index: number }>()
  const placed = new Map<Drawn, number>()
  for (const piece of byPlace([...whole, ...parts.filter((p) => p.properties.is_underground !== true && here(p.points))])) {
    const area = areaOf(piece.points)
    if (area < least) continue
    const found = other(within(piece))
    const d = found ? joinedTo(piece, area, found) : piece
    const outline = ringOf(d.points, 0.25, unit)
    if (!outline) continue
    const holes = ringsOf(d.holes, 6, 0.25)
    const [own, storeys] = [number(said(d, 'height', 'building:height')), number(said(d, 'num_floors', 'building:levels'))]
    const kind = String(said(d, 'class', 'building', 'subtype') ?? '')
    const what = MONUMENTS.has(kind) ? 'monument' : HALLS.has(kind) ? 'hall' : 'house'
    const high = own && own > 0 ? own : storeys ? storeys * storey : height
    const foot = number(said(d, 'min_height')) ?? (number(said(d, 'min_floor', 'building:min_level')) ?? 0) * storey
    const name = text(said(piece, 'name'))
    if (name) names[buildings.length] = name
    else if (found && area * high > (called.get(found)?.volume ?? 0)) called.set(found, { volume: area * high, index: buildings.length })
    placed.set(piece, buildings.length)
    buildings.push([Math.round(high / unit), Math.round(Math.min(foot, high) / unit), HEIGHTS.indexOf(own && own > 0 ? 'measured' : storeys ? 'storeys' : 'guessed'), BUILDINGS.indexOf(what), outline, ...holes])
  }
  const pieceAt = overlay([...placed.keys()])
  for (const d of maps.names ?? []) {
    const name = text(said(d, 'name'))
    if (!name || !d.closed || d.points.length < 3) continue
    // One that the first map has as a part of something larger: that is called so, unless it has a name.
    const larger = called.has(d) ? undefined : pieceAt(within(d))
    const index = called.get(d)?.index ?? (larger && placed.get(larger))
    if (index !== undefined && (called.has(d) || !names[index])) names[index] = name
  }
  const ways: NonNullable<TownFile['ways']> = []
  for (const d of byPlace((maps.ways ?? []).filter((w) => !w.closed && w.points.length > 1))) {
    const way = ROADS[String(said(d, 'class', 'highway', 'railway') ?? '')]
    if (!way || inTunnel(d)) continue
    // A pavement beside its road is part of the road, as wide as that is drawn.
    if (['sidewalk', 'crosswalk', 'crossing'].includes(String(said(d, 'subclass', 'footway') ?? ''))) continue
    const width = number(said(d, 'width')) ?? way[1]
    const round = radius === Infinity ? [d.points] : cutLine(d.points, radius)
    for (const line of cutToBounds ? round.flatMap(cutToBounds) : round) {
      const slim = simplified(line, 0.3)
      ways.push([WAYS.indexOf(way[0]), Math.round(width / unit), packed(slim, unit)])
    }
  }
  const grounds: NonNullable<TownFile['grounds']> = []
  for (const d of byPlace((maps.grounds ?? []).filter((g) => g.closed && g.points.length > 2))) {
    const kind = String(said(d, 'class', 'leisure', 'landuse', 'natural', 'water', 'highway', 'place', 'subtype') ?? '')
    const sub = String(d.properties.subtype ?? '')
    const what = WATER.has(kind) || WATER.has(sub) ? 'water' : GREEN.has(kind) ? 'green' : SPORT.has(kind) ? 'sport' : SQUARE.has(kind) ? 'square' : null
    // One across the bounds is whole, or not there, decided by a point well inside it.
    if (!what || inTunnel(d) || (bounds && !bounded(within(d)))) continue
    const outline = ringOf(radius === Infinity ? d.points : cut(d.points, radius), 0.5, unit)
    if (!outline || areaOf(d.points) < 25) continue
    const holes = ringsOf(d.holes?.filter((hole) => hole.every((p) => Math.hypot(...p) < radius)), 15, 0.5)
    grounds.push([GROUNDS.indexOf(what), outline, ...holes])
  }
  const trees = byPlace((maps.trees ?? []).filter((t) => t.points.length === 1 && Math.hypot(...t.points[0]) <= radius && bounded(t.points[0]))).map((t) => t.points[0])
  return { form: 1, title, credit, ...(link ? { link } : {}), ...(licence ? { licence } : {}), origin, ...(north ? { north } : {}), unit, buildings, ...(Object.keys(names).length ? { names } : {}), ways, grounds, trees: packed(trees, unit), ...(maps.relief?.length ? { relief: makeRelief(maps.relief, (at) => Math.hypot(...at) <= radius && bounded(at), { cell: reliefCell, key: reliefKey }) } : {}) }
}

/** How many of a town's buildings have a height that somebody measured, one worked out from storeys, and a guess. */
export const heightsKnown = (file: Pick<TownFile, 'buildings'>) => Object.fromEntries(HEIGHTS.map((name, i) => [name, file.buildings.filter((b) => b[2] === i).length])) as Record<Of<typeof HEIGHTS>, number>
