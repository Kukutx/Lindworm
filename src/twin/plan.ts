import type { Value } from './expression'
import { onPlane } from './mapping'
import type { EntityModel, PartModel } from './model'
import { boxOf, simplified, stripOf, type Point } from './outline'

/**
 * Plans drawn elsewhere, as what a model file says: the shapes of a GeoJSON file (a map: fields, roads, districts) or of a
 * DXF file (a drawing: rooms, walls, machines). It is done once, and what comes out is part of the model, to be read and
 * changed like the rest of it.
 */

/** One shape of a plan, in metres, x to the right and z towards the reader. */
export interface Drawn {
  /** The drawing's layer; of a map, none. */
  layer: string
  /** What it is called there: the feature's id, the block's name. */
  name: string | null
  /** One point is a thing at a place; `closed`, an outline; else a line. */
  points: Point[]
  closed: boolean
  holes?: Point[][]
  /** Degrees, 0 facing +z. */
  heading?: number
  properties: Record<string, Value>
}
export interface Plan {
  drawn: Drawn[]
  /** What was passed over, in words, each with how often. */
  left: string[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const tallyOf = () => {
  const counts = new Map<string, number>()
  return { add: (what: string) => void counts.set(what, (counts.get(what) ?? 0) + 1), list: () => [...counts].map(([what, n]) => `${what} (${n})`) }
}
/** Without the corner that closes a ring by saying the first again. */
const ringOf = (points: Point[]) => (points.length > 1 && Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) < 1e-6 ? points.slice(0, -1) : points)

export interface MapOptions {
  /** Latitude and longitude of the model's own origin; the middle of the map, without one. */
  origin?: [number, number]
  /** The compass direction, in degrees, that the plan's far side looks in. */
  north?: number
}

/** The shapes of a GeoJSON file: positions on the earth, [longitude, latitude], laid on the plan as a mapping lays them. */
export function readGeoJson(source: unknown, { origin, north = 0 }: MapOptions = {}): Plan {
  if (!isObject(source) || typeof source.type !== 'string') throw new Error('this is no GeoJSON: it has no "type"')
  const features = source.type === 'FeatureCollection' ? (source.features as unknown[]) : source.type === 'Feature' ? [source] : [{ type: 'Feature', properties: {}, geometry: source }]
  if (!Array.isArray(features)) throw new Error('this is no GeoJSON: its "features" are no list')
  const left = tallyOf()
  const positions: Point[] = []
  const eachPosition = (v: unknown): void => {
    if (!Array.isArray(v)) return
    if (typeof v[0] === 'number' && typeof v[1] === 'number') positions.push([v[0], v[1]])
    else v.forEach(eachPosition)
  }
  const geometriesOf = (g: unknown): Record<string, unknown>[] => (!isObject(g) ? [] : g.type === 'GeometryCollection' && Array.isArray(g.geometries) ? g.geometries.flatMap(geometriesOf) : [g])
  const all = features.flatMap((f) => (isObject(f) ? geometriesOf(f.geometry).map((g) => ({ f, g })) : []))
  for (const { g } of all) eachPosition(g.coordinates)
  if (!positions.length) throw new Error('there is nothing drawn in it')
  if (positions.some(([lon, lat]) => Math.abs(lon) > 180.0001 || Math.abs(lat) > 90.0001)) throw new Error('its positions are not in degrees: GeoJSON has them as [longitude, latitude] (WGS 84)')
  const { middle } = boxOf(positions)
  const at: [number, number] = origin ?? [middle[1], middle[0]]
  const [sin, cos] = [Math.sin((north * Math.PI) / 180), Math.cos((north * Math.PI) / 180)]
  const lay = (p: unknown): Point => {
    const [lon, lat] = p as [number, number]
    const [east, up] = onPlane(at, lat, lon)
    return [east * cos - up * sin, -(up * cos + east * sin)]
  }
  const line = (list: unknown) => (Array.isArray(list) ? list.map(lay) : [])
  const drawn: Drawn[] = []
  for (const { f, g } of all) {
    const properties = Object.fromEntries(Object.entries(isObject(f.properties) ? f.properties : {}).filter((entry): entry is [string, Value] => ['string', 'number', 'boolean'].includes(typeof entry[1])))
    const id = f.id ?? properties.id ?? properties.name
    const add = (points: Point[], closed: boolean, holes: Point[][] = []) => drawn.push({ layer: '', name: id === undefined || id === null ? null : String(id), points: closed ? ringOf(points) : points, closed, ...(holes.length ? { holes: holes.map(ringOf) } : {}), properties })
    const polygon = (rings: unknown) => Array.isArray(rings) && add(line(rings[0]), true, rings.slice(1).map(line))
    const c = g.coordinates
    const many = Array.isArray(c) ? c : []
    if (g.type === 'Point') add([lay(c)], false)
    else if (g.type === 'MultiPoint') many.forEach((p) => add([lay(p)], false))
    else if (g.type === 'LineString') add(line(c), false)
    else if (g.type === 'MultiLineString') many.forEach((l) => add(line(l), false))
    else if (g.type === 'Polygon') polygon(c)
    else if (g.type === 'MultiPolygon') many.forEach(polygon)
    else left.add(String(g.type))
  }
  return { drawn, left: left.list() }
}

/** Metres in one of a drawing's units, by the number its header names them with. */
const UNITS: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 14: 0.1 }
const RAD = Math.PI / 180

export interface DrawingOptions {
  /** Metres in one of its units: by its header, or 1 where that names none. */
  scale?: number
  /** The point of the drawing, in its own units, that becomes the origin; the middle of what is drawn, without one. */
  origin?: Point
}

/**
 * The shapes of a DXF file in its text form: lines, polylines with their arcs, circles, arcs, and inserted blocks, each of
 * which becomes one point with its name. What blocks are made of, hatches, splines and dimensions are left out and named.
 */
export function readDxf(text: string, { scale, origin }: DrawingOptions = {}): Plan {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('this DXF file is binary: save it as text (ASCII)')
  const lines = text.split(/\r\n|\r|\n/)
  const pairs: [number, string][] = []
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i])
    if (!Number.isInteger(code)) throw new Error(`this is no DXF file: line ${i + 1} should be a number`)
    pairs.push([code, lines[i + 1].trim()])
  }
  // One record after another, each opened by a 0.
  const records: { kind: string; section: string; has: [number, string][] }[] = []
  let section = ''
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i]
    if (code === 0) {
      if (value === 'SECTION') section = pairs[i + 1]?.[1] ?? ''
      else if (value === 'ENDSEC') section = ''
      records.push({ kind: value, section, has: [] })
    } else records[records.length - 1]?.has.push([code, value])
  }
  if (!records.some((r) => r.section === 'ENTITIES')) throw new Error('this is no DXF file: it has no ENTITIES')
  const header = records.find((r) => r.section === 'HEADER')?.has ?? []
  const units = header.findIndex(([code, value]) => code === 9 && value === '$INSUNITS')
  const metres = scale ?? UNITS[Number(header[units + 1]?.[1])] ?? 1

  const left = tallyOf()
  const drawn: Drawn[] = []
  const record = (has: [number, string][]) => {
    const num = (code: number, otherwise = 0) => {
      const found = has.find(([c]) => c === code)
      return found && Number.isFinite(Number(found[1])) ? Number(found[1]) : otherwise
    }
    return { num, text: (code: number) => has.find(([c]) => c === code)?.[1] }
  }
  /** Points along an arc, a step at most every ten degrees; the first left out. */
  const arc = (cx: number, cy: number, r: number, from: number, by: number): Point[] => {
    const steps = Math.max(1, Math.ceil(Math.abs(by) / (10 * RAD)))
    return Array.from({ length: steps }, (_, i): Point => {
      const a = from + (by * (i + 1)) / steps
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
    })
  }
  /** A polyline's corners with the arcs its bulges stand for: the tangent of a quarter of each arc's angle. */
  const bulged = (corners: { at: Point; bulge: number }[], closed: boolean): Point[] => {
    const out: Point[] = []
    corners.forEach(({ at: [ax, ay], bulge }, i) => {
      out.push([ax, ay])
      const next = corners[i + 1] ?? (closed ? corners[0] : undefined)
      if (!bulge || !next) return
      const [bx, by] = next.at
      const turn = 4 * Math.atan(bulge)
      const long = Math.hypot(bx - ax, by - ay)
      if (long < 1e-9) return
      const off = long / 2 / Math.tan(turn / 2)
      const [cx, cy] = [(ax + bx) / 2 - ((by - ay) / long) * off, (ay + by) / 2 + ((bx - ax) / long) * off]
      out.push(...arc(cx, cy, Math.hypot(ax - cx, ay - cy), Math.atan2(ay - cy, ax - cx), turn).slice(0, -1))
    })
    return out
  }
  const add = (layer: string, points: Point[], closed: boolean, more: Partial<Drawn> = {}) => points.length && drawn.push({ layer, name: null, points: closed ? ringOf(points) : points, closed, properties: {}, ...more })
  for (let i = 0; i < records.length; i++) {
    const { kind, has } = records[i]
    if (records[i].section !== 'ENTITIES' || kind === 'SECTION' || kind === 'ENDSEC') continue
    const { num, text: word } = record(has)
    const layer = word(8) ?? '0'
    const at: Point = [num(10), num(20)]
    if (kind === 'LINE') add(layer, [at, [num(11), num(21)]], false)
    else if (kind === 'CIRCLE') add(layer, arc(...at, num(40), 0, 2 * Math.PI), true)
    else if (kind === 'ARC') {
      const from = num(50) * RAD
      const by = ((((num(51) - num(50)) % 360) + 360) % 360 || 360) * RAD
      add(layer, [[at[0] + num(40) * Math.cos(from), at[1] + num(40) * Math.sin(from)], ...arc(...at, num(40), from, by)], false)
    } else if (kind === 'LWPOLYLINE') {
      const corners: { at: Point; bulge: number }[] = []
      for (const [code, value] of has) {
        if (code === 10) corners.push({ at: [Number(value), 0], bulge: 0 })
        else if (code === 20 && corners.length) corners[corners.length - 1].at[1] = Number(value)
        else if (code === 42 && corners.length) corners[corners.length - 1].bulge = Number(value)
      }
      const closed = (num(70) & 1) === 1
      add(layer, bulged(corners, closed), closed)
    } else if (kind === 'POLYLINE') {
      const corners: { at: Point; bulge: number }[] = []
      while (records[i + 1]?.kind === 'VERTEX') {
        const vertex = record(records[++i].has)
        corners.push({ at: [vertex.num(10), vertex.num(20)], bulge: vertex.num(42) })
      }
      const closed = (num(70) & 1) === 1
      add(layer, bulged(corners, closed), closed)
    } else if (kind === 'INSERT') add(layer, [at], false, { name: word(2) ?? null, heading: num(50) })
    else if (kind !== 'SEQEND' && kind !== 'VERTEX') left.add(kind)
  }
  if (!drawn.length) throw new Error(`there is nothing in it that can be used${left.list().length ? `, only ${left.list().join(', ')}` : ''}`)
  // A drawing's y goes up the page, and the plan's z down it.
  const [ox, oy] = origin ?? boxOf(drawn.flatMap((d) => d.points)).middle
  const lay = ([x, y]: Point): Point => [(x - ox) * metres, -(y - oy) * metres]
  return { drawn: drawn.map((d) => ({ ...d, points: d.points.map(lay) })), left: left.list() }
}

export interface EntityOptions {
  type: string
  place?: string
  floor?: string
  /** `{n}` counts, `{name}` is what it is called there, any other word one of its properties. By its name, or its type and a number. */
  id?: string
  /** A model's properties, each by the name of the property of the map it is read from. */
  properties?: Record<string, string>
  /** Metres, or the name of the property that has them. */
  height?: number | string
  width?: number | string
  /** Leaves out the corners that lie less than this many metres off the line. */
  within?: number
}

const cm = (n: number) => Math.round(n * 100) / 100 || 0
const tidy = (points: readonly Point[], within: number): Point[] => simplified(points, within).map(([x, z]) => [cm(x), cm(z)])
const distinct = (points: readonly (readonly [number, number])[]) => new Set(points.map(String)).size
/** What an id may not have in it. */
const clean = (id: string) => id.replace(/[{}"'<>]/g, '').trim().slice(0, 80)

/** A plan's shapes as things of one type, but for those too small to draw. */
export function entitiesOf(drawn: readonly Drawn[], { type, place, floor, id, properties = {}, height, width, within = 0 }: EntityOptions): EntityModel[] {
  const taken = new Set<string>()
  return drawn.flatMap((d, i): EntityModel[] => {
    const known: Record<string, Value> = { ...d.properties, name: d.name ?? d.properties.name ?? null, layer: d.layer, n: i + 1 }
    const named = clean(id !== undefined ? id.replace(/\{(\w+)\}/g, (_, key: string) => String(known[key] ?? '')) : (d.name ?? '')) || `${type}-${i + 1}`
    let own = named
    for (let n = 2; taken.has(own); n++) own = `${named}-${n}`
    const metres = (of: number | string | undefined) => {
      const n = typeof of === 'string' ? Number(d.properties[of]) : of
      return n !== undefined && n > 0 && Number.isFinite(n) ? cm(n) : undefined
    }
    const [tall, wide] = [metres(height), metres(width)]
    const values = Object.entries(properties).flatMap(([key, from]) => (d.properties[from] === undefined ? [] : [[key, d.properties[from]] as const]))
    const shape: Partial<EntityModel> =
      d.points.length === 1
        ? { at: d.heading ? [cm(d.points[0][0]), cm(d.points[0][1]), cm(d.heading)] : [cm(d.points[0][0]), cm(d.points[0][1])] }
        : d.closed
          ? { outline: tidy(d.points, within), ...(d.holes ? { holes: d.holes.map((hole) => tidy(hole, within)) } : {}) }
          : { line: tidy(d.points, within), ...(wide === undefined ? {} : { width: wide }) }
    // Smaller than a centimetre, or on one line: nothing of it could be drawn.
    if ((shape.line && distinct(shape.line) < 2) || (shape.outline && distinct(shape.outline) < 3)) return []
    taken.add(own)
    return [{
      id: own,
      type,
      ...(place === undefined ? {} : { place }),
      ...(floor === undefined ? {} : { floor }),
      ...shape,
      ...(tall === undefined || d.points.length === 1 ? {} : { height: tall }),
      ...(values.length ? { properties: Object.fromEntries(values) } : {}),
    }]
  })
}

/** A plan's outlines and lines as what stands in a place and never changes: walls, buildings, basins. */
export const structuresOf = (drawn: readonly Drawn[], { height = 3, width = 0.2, within = 0, color }: { height?: number; width?: number; within?: number; color?: string } = {}): PartModel[] =>
  drawn
    .filter((d) => distinct(d.points.map(([x, z]) => [cm(x), cm(z)] as const)) > (d.closed ? 2 : 1))
    .map((d) => ({
      shape: 'prism',
      size: [height],
      outline: d.closed ? tidy(d.points, within) : tidy(stripOf(simplified(d.points, within), width), 0),
      ...(d.closed && d.holes ? { holes: d.holes.map((hole) => tidy(hole, within)) } : {}),
      ...(color === undefined ? {} : { color }),
    }))
