import { describe, expect, it } from 'vitest'
import { isCityJson, joined, readCityJson } from './cityJson'
import { areaOf, makeTown, readTown } from './town'
import type { Point } from './outline'

type Vec = [number, number, number]
/** Vertices as a file has them: each once, in whole millimetres past a corner. */
const CORNER: Vec = [690_000, 4_929_000, 50]
class Model {
  vertices: Vec[] = []
  objects: Record<string, unknown> = {}
  at = (v: Vec) => {
    const whole = v.map((n) => Math.round(n * 1000)) as Vec
    const i = this.vertices.findIndex((w) => w.every((n, k) => n === whole[k]))
    return i >= 0 ? i : this.vertices.push(whole) - 1
  }
  ring = (...points: Vec[]) => points.map(this.at)
  /** The faces of a block, the ground first and the roof last, facing outwards. */
  block([x, y, z]: Vec, [w, d, h]: Vec, ridge = 0) {
    const [a, b, c, e]: Vec[] = [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]
    const up = ([x, y, z]: Vec, by = h): Vec => [x, y, z + by]
    const walls = [[a, b], [b, c], [c, e], [e, a]].map(([p, q]) => [this.ring(p, q, up(q), up(p))])
    if (!ridge) return { boundaries: [[this.ring(a, e, c, b)], ...walls, [this.ring(up(a), up(b), up(c), up(e))]], kinds: ['GroundSurface', ...walls.map(() => 'WallSurface'), 'RoofSurface'] }
    const [s, t]: Vec[] = [[x + w / 2, y, z + h + ridge], [x + w / 2, y + d, z + h + ridge]]
    return {
      boundaries: [[this.ring(a, e, c, b)], ...walls, [this.ring(up(a), up(b), s)], [this.ring(up(c), up(e), t)], [this.ring(up(b), up(c), t, s)], [this.ring(up(e), up(a), s, t)]],
      kinds: ['GroundSurface', ...walls.map(() => 'WallSurface'), 'WallSurface', 'WallSurface', 'RoofSurface', 'RoofSurface'],
    }
  }
  solid({ boundaries, kinds }: { boundaries: number[][][]; kinds: string[] }, lod = '2.2', said = true) {
    const surfaces = [...new Set(kinds)].map((type) => ({ type }))
    return { type: 'Solid', lod, boundaries: [boundaries], ...(said ? { semantics: { surfaces, values: [kinds.map((k) => surfaces.findIndex((s) => s.type === k))] } } : {}) }
  }
  text(head: object = {}) {
    return JSON.stringify({ type: 'CityJSON', version: '2.0', transform: { scale: [0.001, 0.001, 0.001], translate: CORNER }, metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/25832' }, CityObjects: this.objects, vertices: this.vertices, ...head })
  }
}
const size = (points: readonly Point[]) => [0, 1].map((k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k])))

describe('readCityJson', () => {
  it('has a building with a pitched roof as high as a flat one with as much room under it', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', attributes: { name: 'Town Hall', storeysAboveGround: 3, tags: ['x'] }, geometry: [m.solid(m.block([0, 0, 0], [10, 20, 8], 4))] }
    m.objects.T1 = { type: 'SolitaryVegetationObject', geometry: [] }
    const { drawn, left } = readCityJson(m.text())
    expect(drawn).toHaveLength(1)
    expect(drawn[0]).toMatchObject({ name: 'B1', closed: true, properties: { name: 'Town Hall', height: 10, num_floors: 3 } })
    expect(areaOf(drawn[0].points)).toBeCloseTo(200, 0)
    // The grid turns a little from north there, and a metre of it is 0.9996 to 1.0004 long.
    expect(size(drawn[0].points)[0]).toBeGreaterThan(10)
    expect(size(drawn[0].points)[0]).toBeLessThan(11)
    expect(left).toEqual(['SolitaryVegetationObject (1)'])
  })

  it('finds the ground and the roof of a block nobody has named the faces of', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', geometry: [m.solid(m.block([0, 0, 0], [10, 20, 8]), '1.2', false)] }
    expect(readCityJson(m.text()).drawn[0].properties).toEqual({ height: 8 })
  })

  it('takes the most detailed form that says a height, and where none does, what is written of it', () => {
    const m = new Model()
    const footprint = (x: number) => ({ type: 'MultiSurface', lod: '0', boundaries: [[m.ring([x, 0, 0], [x + 10, 0, 0], [x + 10, 10, 0], [x, 10, 0])]] })
    m.objects.B1 = { type: 'Building', geometry: [footprint(0), m.solid(m.block([0, 0, 0], [10, 10, 5]), '1.2'), m.solid(m.block([0, 0, 0], [10, 10, 6], 2), '2.2')] }
    m.objects.B2 = { type: 'Building', attributes: { measuredHeight: 12.5 }, geometry: [footprint(50)] }
    m.objects.B3 = { type: 'Building', geometry: [footprint(100)] }
    m.objects.B4 = { type: 'Building', geometry: [] }
    const { drawn, left } = readCityJson(m.text())
    expect(drawn.map((d) => d.properties.height)).toEqual([7, 12.5, undefined])
    expect(left).toEqual(['Building without a form that can be used (1)'])
  })

  it('has a building in its parts, over one ground, with its name on the largest', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', attributes: { name: 'Church' }, children: ['P1', 'P2'], geometry: [{ type: 'MultiSurface', lod: '0', boundaries: [[m.ring([0, 0, 0], [40, 0, 0], [40, 10, 0], [0, 10, 0])]] }] }
    m.objects.P1 = { type: 'BuildingPart', parents: ['B1'], geometry: [m.solid(m.block([0, 0, 0], [30, 10, 12]))] }
    m.objects.P2 = { type: 'BuildingPart', parents: ['B1'], geometry: [m.solid(m.block([30, 0, 2], [10, 10, 20]))] }
    const { drawn } = readCityJson(m.text())
    expect(drawn.map((d) => [d.name, d.properties.height, d.properties.name])).toEqual([['P1', 12, 'Church'], ['P2', 22, undefined]])
  })

  it('reads a line to each feature, each with corners of its own', () => {
    const features = [0, 100].map((x) => {
      const m = new Model()
      m.objects[`B${x}`] = { type: 'Building', geometry: [m.solid(m.block([x, 0, 0], [10, 10, 5 + x / 100]))] }
      return JSON.stringify({ type: 'CityJSONFeature', id: `B${x}`, CityObjects: m.objects, vertices: m.vertices })
    })
    const text = [new Model().text(), ...features, ''].join('\n')
    expect(isCityJson(text)).toBe(true)
    const { drawn } = readCityJson(text)
    expect(drawn.map((d) => d.properties.height)).toEqual([5, 6])
    expect(drawn[1].points[0][0] - drawn[0].points[0][0]).toBeGreaterThan(99)
  })

  it('lies on the plan by the system it names, by a point where that is not known, and turned as the plan is', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', geometry: [m.solid(m.block([100, 50, 0], [10, 20, 8]))] }
    const middle = ({ points }: { points: Point[] }) => [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length)
    const unknown = m.text({ metadata: { referenceSystem: 'EPSG:2056' } })
    expect(() => readCityJson(unknown)).toThrow(/"EPSG:2056".*say where the origin lies/)
    expect(() => readCityJson(m.text({ metadata: {} }))).toThrow(/does not name/)
    const at: Point = [CORNER[0], CORNER[1]]
    const [x, z] = middle(readCityJson(unknown, { at }).drawn[0])
    expect([x, z].map((n) => Math.round(n * 1000) / 1000)).toEqual([105, -60])
    const [tx, tz] = middle(readCityJson(unknown, { at, north: 90 }).drawn[0])
    expect([tx, tz].map((n) => Math.round(n * 1000) / 1000)).toEqual([-60, -105])
    // Without an origin the middle of the model is that.
    expect(Math.hypot(...middle(readCityJson(m.text()).drawn[0]))).toBeLessThan(0.01)
  })

  it('measures in metres what is written in degrees', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', geometry: [m.solid(m.block([0, 0, 0], [10, 20, 8]))] }
    // A block of 10 by 20 m in Bologna: about 0.0001 degrees each way.
    const degree = [1 / (111_195 * Math.cos((44.49 * Math.PI) / 180)), 1 / 111_195]
    const { drawn } = readCityJson(m.text({ transform: { scale: [degree[0] / 1000, degree[1] / 1000, 0.001], translate: [11.34, 44.49, 50] }, metadata: { referenceSystem: 'EPSG:4326' } }), { origin: [44.49, 11.34] })
    expect(drawn[0].properties).toEqual({ height: 8 })
    const [w, d] = size(drawn[0].points)
    expect(w / 10).toBeCloseTo(1, 1)
    expect(d / 20).toBeCloseTo(1, 1)
    // It lies to the north and east of the origin, with its corner on it.
    expect(Math.min(...drawn[0].points.map((p) => p[0]))).toBeCloseTo(0, 2)
    expect(Math.max(...drawn[0].points.map((p) => p[1]))).toBeCloseTo(0, 2)
  })

  it('makes no ground of a roof where there is nothing else', () => {
    const m = new Model()
    const roof = (z: number, x = 0) => [m.ring([x, 0, z], [x + 10, 0, z], [x + 10, 20, z], [x, 20, z])]
    const roofs = (...boundaries: number[][][]) => ({ type: 'MultiSurface', lod: '2', boundaries, semantics: { surfaces: [{ type: 'RoofSurface' }, { type: 'WallSurface' }], values: boundaries.map(() => 0) } })
    m.objects.B1 = { type: 'Building', attributes: { measuredHeight: 24 }, geometry: [roofs(roof(24))] }
    m.objects.B2 = { type: 'Building', attributes: { measuredHeight: 12 }, geometry: [roofs(roof(12, 40), roof(9, 50))] }
    // With a wall down to the ground it says itself how high it is.
    const walled = roofs(roof(15, 80), [m.ring([80, 0, 3], [90, 0, 3], [90, 0, 15], [80, 0, 15])])
    walled.semantics.values = [0, 1]
    m.objects.B3 = { type: 'Building', geometry: [walled] }
    const { drawn } = readCityJson(m.text())
    expect(drawn.map(({ properties, points }) => [properties?.height, Math.round(areaOf(points))])).toEqual([[24, 200], [12, 400], [12, 200]])
  })

  it('becomes a town whose heights are measured', () => {
    const m = new Model()
    m.objects.B1 = { type: 'Building', attributes: { name: 'Hall' }, geometry: [m.solid(m.block([0, 0, 0], [10, 20, 8], 4))] }
    const town = readTown(makeTown({ buildings: readCityJson(m.text()).drawn }, { title: 'T', credit: 'C', origin: [44.5, 11.4] }))
    expect(town.buildings).toMatchObject([{ height: 10, known: 'measured', name: 'Hall' }])
  })

  it('refuses what is no city model', () => {
    expect(() => readCityJson('{"type":"FeatureCollection"}')).toThrow(/no CityJSON/)
    expect(() => readCityJson(new Model().text())).toThrow(/no building/)
    expect(isCityJson('{"type":"FeatureCollection","features":[]}')).toBe(false)
    expect(isCityJson(new Model().text())).toBe(true)
    // Wherever in the file it says so, and only where the file itself does.
    const long = 'x'.repeat(5000)
    expect(isCityJson(JSON.stringify({ metadata: { title: long }, type: 'CityJSON', vertices: [], extensions: long }, null, 2))).toBe(true)
    expect(isCityJson(JSON.stringify({ type: 'FeatureCollection', features: [{ properties: { type: 'CityJSON' } }] }))).toBe(false)
  })
})

describe('joined', () => {
  const box = (x: number, y: number, w: number, d: number): Point[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]
  const areas = (list: Point[][][]) => list.map((rings) => rings.map((ring) => Math.round(areaOf(ring))))
  it('makes one outline of triangles, whichever way round each goes', () => {
    const out = joined([[[[0, 0], [10, 0], [10, 10]]], [[[0, 0], [0, 10], [10, 10]]]])
    expect(areas(out)).toEqual([[100]])
    expect(out[0][0]).toHaveLength(4)
  })
  it('joins pieces of which one has a long edge where its neighbours have short ones', () => {
    const box = (x: number, y: number, w: number, d: number): Point[][] => [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]]
    const out = joined([box(0, 0, 2, 4), box(2, 0, 2, 2), box(2, 2, 2, 2)])
    expect(out).toHaveLength(1)
    expect(out[0]).toHaveLength(1)
    expect(areaOf(out[0][0])).toBeCloseTo(16)
  })

  it('leaves a courtyard open that lies between pieces, or is cut out of one', () => {
    const round = [box(0, 0, 10, 10), box(10, 0, 10, 10), box(20, 0, 10, 10), box(20, 10, 10, 10), box(20, 20, 10, 10), box(10, 20, 10, 10), box(0, 20, 10, 10), box(0, 10, 10, 10)]
    expect(areas(joined(round.map((ring) => [ring])))).toEqual([[900, 100]])
    expect(areas(joined([[box(0, 0, 30, 30), box(10, 10, 10, 10)]]))).toEqual([[900, 100]])
  })
  it('keeps two that touch at a corner, or not at all, apart', () => {
    expect(areas(joined([[box(0, 0, 10, 10)], [box(10, 10, 5, 5)], [box(50, 0, 2, 2)]])).sort()).toEqual([[100], [25], [4]].sort())
  })
})
