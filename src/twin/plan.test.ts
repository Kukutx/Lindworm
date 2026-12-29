import { describe, expect, it } from 'vitest'
import { readModel, type TwinModel } from './model'
import { boxOf, covers, inside, simplified, stripOf, type Point } from './outline'
import { entitiesOf, readDxf, readGeoJson, structuresOf, type Drawn } from './plan'
import { TwinState } from './state'

const area = (ring: readonly Point[]) => Math.abs(ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0)) / 2

describe('outlines', () => {
  it('a line is as wide as it says all along, and no spike stands out at a sharp turn', () => {
    expect(stripOf([[0, 0], [10, 0]], 2)).toEqual([[0, 1], [10, 1], [10, -1], [0, -1]])
    expect(area(stripOf([[0, 0], [10, 0], [10, 10]], 2))).toBeCloseTo(40)
    const sharp = stripOf([[0, 0], [100, 0], [0, 5]], 4)
    expect(boxOf(sharp).size[0]).toBeLessThan(107)
    expect(stripOf([[1, 1], [1, 1]], 2)).toEqual([])
  })

  it('a point is in it or not, and corners that say nothing are left out', () => {
    const ell: Point[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]]
    expect([inside(ell, 2, 8), inside(ell, 8, 2), inside(ell, 8, 8), inside(ell, -1, 2)]).toEqual([true, true, false, false])
    expect(simplified([[0, 0], [5, 0.05], [10, 0], [10, 10]] as Point[], 0.1)).toEqual([[0, 0], [10, 0], [10, 10]])
    // Out and back again: far from the stretch that would be left, though on its line.
    expect(simplified([[0, 0], [100, 0], [1, 0]] as Point[], 0.5)).toHaveLength(3)
  })
})

describe('a thing with a shape of its own', () => {
  const model = (entity: object, parts: object[] = [{ shape: 'plan', size: [1] }]) =>
    readModel({ id: 'm', title: 'M', places: [{ id: 'A', name: 'A', origin: [0, 0], size: [100, 100] }], types: { field: { label: 'Field', size: [10, 1, 10], parts }, cow: { label: 'Cow', size: [1, 1, 2], stands: 'at', properties: { at: { label: 'At', kind: 'ref' } } } }, entities: [{ id: 'F', type: 'field', place: 'A', ...entity }] })

  it('stands in the middle of it, as large as it is', () => {
    const { model: m, problems } = model({ at: [10, 20], outline: [[0, 0], [30, 0], [30, 10], [0, 10]], height: 4 })
    expect(problems).toEqual([])
    expect(m!.entities[0]).toMatchObject({ at: [25, 25, 0], size: [30, 4, 10], outline: [[-15, -5], [15, -5], [15, 5], [-15, 5]] })
    const turned = model({ at: [0, 0, 90], line: [[0, 0], [20, 0]], width: 6 }).model!.entities[0]
    expect(turned.size).toEqual([20, 1, 6])
    // As wide as its type is deep, where it does not say.
    expect(model({ line: [[0, 0], [20, 0]] }).model!.entities[0].size).toEqual([20, 1, 10])
    expect(turned.at).toEqual([expect.closeTo(0), expect.closeTo(-10), 90])
  })

  it('has those that stand in it within it', () => {
    const hole: Point[] = [[8, 0.5], [16, 0.5], [16, 3.5], [8, 3.5]]
    const { model: m } = model({ outline: [[0, 0], [20, 0], [20, 4], [4, 4], [4, 20], [0, 20]], holes: [hole] })
    const state = new TwinState({ ...m!, entities: [...m!.entities, ...Array.from({ length: 12 }, (_, i) => ({ id: `C${i}`, type: 'cow', properties: { at: 'F' } }))] } as TwinModel)
    return import('./hosts').then(({ settle }) => {
      settle(state, Infinity)
      const f = state.entities.get('F')!
      const { outline, holes } = state.outlineOf(f)!
      for (const c of state.ofType('cow')) expect(covers({ outline: outline!, holes }, c.x - f.x, c.z - f.z), c.id).toBe(true)
      expect(covers({ outline: outline!, holes }, 2, -8)).toBe(false)
    })
  })

  it('that makes no sense is refused, saying where', () => {
    const says = (entity: object, parts?: object[]) => model(entity, parts).problems
    expect(says({ at: [0, 0], outline: [[0, 0], [1, 1]] })).toEqual(['entities[0].outline: needs at least three corners'])
    expect(says({ outline: [[0, 0], [1, 1], [2, 0]], line: [[0, 0], [1, 1]] })).toEqual(['entities[0].line: a thing has an outline or a line, not both'])
    expect(says({ line: [[5, 5], [5, 5]] })).toEqual(['entities[0].line: needs at least two points that are not the same'])
    expect(says({ line: [[0, 0], [1, 1]], width: 0 })).toEqual(['entities[0].width: has to be more than nothing'])
    expect(says({ at: [0, 0] }, [{ shape: 'plan', size: [1], turn: [0, 1, 0] }])).toEqual(['types.field.parts[0].turn: is not for the shape "plan"'])
  })
})

describe('a map', () => {
  // About 78.8 m east and 111.1 m north a thousandth of a degree, at 45° north.
  const square = [[9, 45], [9.001, 45], [9.001, 45.001], [9, 45.001], [9, 45]]
  const map = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', id: 7, properties: { crop: 'maize', high: 2.5, tags: ['x'] }, geometry: { type: 'Polygon', coordinates: [square, [[9.0002, 45.0002], [9.0004, 45.0002], [9.0004, 45.0004], [9.0002, 45.0002]]] } },
      { type: 'Feature', properties: { name: 'Lane' }, geometry: { type: 'MultiLineString', coordinates: [[[9, 45], [9.002, 45]], [[9, 45], [9, 45.002]]] } },
      { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [9.001, 45] } },
      { type: 'Feature', properties: {}, geometry: null },
    ],
  }

  it('is laid on the plan in metres, north away from the reader', () => {
    const { drawn } = readGeoJson(map, { origin: [45, 9] })
    expect(drawn).toHaveLength(4)
    expect(drawn[0].points).toHaveLength(4)
    expect(drawn[0].points[2]).toEqual([expect.closeTo(78.85, 1), expect.closeTo(-111.13, 1)])
    expect(drawn[0].holes).toHaveLength(1)
    // With the plan's far side to the east, what lies north is on the left.
    expect(readGeoJson(map, { origin: [45, 9], north: 90 }).drawn[2].points[1][0]).toBeLessThan(-200)
    // Without an origin, about its own middle.
    expect(boxOf(readGeoJson(map).drawn.flatMap((d) => d.points)).middle.map(Math.abs).every((n) => n < 0.1)).toBe(true)
  })

  it('becomes things of a type, which a model takes as they are', () => {
    const entities = entitiesOf(readGeoJson(map, { origin: [45, 9] }).drawn, { type: 'field', place: 'A', properties: { crop: 'crop' }, height: 'high', width: 5 })
    expect(entities.map((e) => e.id)).toEqual(['7', 'Lane', 'Lane-2', 'field-4'])
    expect(entities[0]).toMatchObject({ height: 2.5, properties: { crop: 'maize' } })
    expect(entities[1]).toMatchObject({ width: 5 })
    expect(entitiesOf(readGeoJson(map).drawn, { type: 'field', id: 'F-{n}' })[1].id).toBe('F-2')
    const { problems } = readModel({ id: 'm', title: 'M', places: [{ id: 'A', name: 'A', origin: [0, 0], size: [9, 9] }], types: { field: { label: 'Field', size: [1, 1, 1], properties: { crop: { label: 'Crop', kind: 'text' } } } }, entities })
    expect(problems).toEqual([])
  })

  it('gives each its own id whatever they are called, and leaves out what is too small to draw', () => {
    const at = (name: string, points: Point[]): Drawn => ({ layer: '', name, points, closed: false, properties: {} })
    const line: Point[] = [[0, 0], [5, 0]]
    const ids = entitiesOf([at('A', line), at('A', line), at('A-2', line), at('B', [[1, 1], [1.001, 1]]), at('B', line)], { type: 'field' }).map((e) => e.id)
    expect(ids).toEqual(['A', 'A-2', 'A-2-2', 'B'])
    expect(structuresOf([at('B', [[1, 1], [1.001, 1]]), at('A', line)])).toHaveLength(1)
  })

  it('in metres of a national grid, or no map at all, is refused', () => {
    expect(() => readGeoJson({ type: 'Point', coordinates: [512000, 5034000] })).toThrow('not in degrees')
    expect(() => readGeoJson({})).toThrow('no GeoJSON')
    expect(() => readGeoJson({ type: 'FeatureCollection', features: [] })).toThrow('nothing drawn')
  })
})

describe('a drawing', () => {
  const dxf = (entities: string, units = 4) => ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', String(units), '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...entities.split(' '), '0', 'ENDSEC', '0', 'EOF'].join('\r\n')

  it('is read in the units of its header, y up the page', () => {
    const { drawn, left } = readDxf(dxf('0 LWPOLYLINE 8 ROOMS 90 4 70 1 10 0 20 0 10 6000 20 0 10 6000 20 4000 10 0 20 4000 0 LINE 8 WALLS 10 0 20 0 11 0 21 4000 0 INSERT 8 KIT 2 PUMP 10 3000 20 1000 50 90 0 HATCH 8 ROOMS'), { origin: [0, 0] })
    expect(drawn[0]).toMatchObject({ layer: 'ROOMS', closed: true, points: [[0, 0], [6, 0], [6, -4], [0, -4]].map(([x, z]) => [expect.closeTo(x), expect.closeTo(z)]) })
    expect(drawn[1]).toMatchObject({ layer: 'WALLS', closed: false })
    expect(drawn[2]).toMatchObject({ name: 'PUMP', heading: 90, points: [[3, -1]] })
    expect(left).toEqual(['HATCH (1)'])
    expect(entitiesOf(drawn, { type: 'pump' })[2]).toEqual({ id: 'PUMP', type: 'pump', at: [3, -1, 90] })
    const [room, wall] = structuresOf(drawn, { height: 2.8, width: 0.2 })
    expect(room).toMatchObject({ shape: 'prism', size: [2.8] })
    expect(boxOf(wall.outline!).size).toEqual([expect.closeTo(0.2), expect.closeTo(4)])
  })

  it('has its arcs as corners close together, whichever way they bend', () => {
    const size = (entities: string) => {
      const { drawn } = readDxf(dxf(entities, 6), { origin: [0, 0] })
      return { area: area(drawn[0].points), ...boxOf(drawn[0].points) }
    }
    // Two half circles make a whole one of radius 1.
    expect(size('0 LWPOLYLINE 8 0 70 1 10 -1 20 0 42 1 10 1 20 0 42 1').area).toBeCloseTo(Math.PI, 1)
    expect(size('0 CIRCLE 8 0 10 0 20 0 40 1').area).toBeCloseTo(Math.PI, 1)
    // Bent to the right of its way instead, the arc goes over the top.
    expect(size('0 LWPOLYLINE 8 0 70 0 10 -1 20 0 42 -1 10 1 20 0').middle[1]).toBeLessThan(-0.4)
    expect(size('0 ARC 8 0 10 0 20 0 40 1 50 270 51 90').middle[0]).toBeCloseTo(0.5, 1)
    expect(size('0 POLYLINE 8 0 70 1 0 VERTEX 10 0 20 0 0 VERTEX 10 2 20 0 0 VERTEX 10 2 20 2 0 SEQEND').area).toBeCloseTo(2)
  })

  it('that is none, is binary or has nothing usable is refused', () => {
    expect(() => readDxf('hello')).toThrow()
    expect(() => readDxf('AutoCAD Binary DXF\r\n')).toThrow('binary')
    expect(() => readDxf(dxf('0 HATCH 8 0'))).toThrow('HATCH (1)')
  })
})
