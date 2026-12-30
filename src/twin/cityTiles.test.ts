import { describe, expect, it } from 'vitest'
import { cutTown, fileOf, idIn, isCity, placeIn, readCity, squaresIn, squaresNear } from './cityTiles'
import { boxOf } from './outline'
import { readTown, type TownFile } from './town'

/** A square of so many metres with its corner at x and z, in steps of 0.1 m. */
const ring = (x: number, z: number, side: number) => [x * 10, z * 10, side * 10, 0, 0, side * 10, -side * 10, 0]
const TOWN: TownFile = {
  form: 1,
  title: 'Here',
  credit: 'Somebody',
  link: 'https://example.org/terms',
  licence: 'ODbL-1.0',
  origin: [44.5, 11.3],
  unit: 0.1,
  buildings: [
    [120, 0, 0, 0, ring(10, 10, 20), ring(12, 12, 16)],
    [90, 0, 2, 0, ring(-60, 40, 5)],
    [972, 0, 0, 1, ring(250, -80, 14)],
    [90, 0, 2, 0, ring(230, 60, 30)],
  ],
  names: { 1: 'Shed', 2: 'Tower' },
  ways: [[0, 80, [0, 500, 3000, 0]], [2, 20, [0, 0, 100, 0]]],
  grounds: [[0, ring(20, 100, 80)], [2, ring(150, 150, 60)]],
  trees: [50, 50, 2000, 100, -4000, 0],
}

describe('a town cut into squares', () => {
  const { city: file, squares } = cutTown(TOWN, 200)
  const whole = readTown(TOWN)

  it('has everything in one square and one only, as it was', () => {
    const parts = [...squares.values()].map((square) => readTown(square))
    const sorted = (list: unknown[]) => list.map((x) => JSON.stringify(x)).sort()
    for (const key of ['buildings', 'ways', 'grounds'] as const) expect(sorted(parts.flatMap((p) => p[key] as unknown[]))).toEqual(sorted(whole[key]))
    const trees = parts.flatMap((p) => p.trees).map(([x, z]) => `${x.toFixed(1)} ${z.toFixed(1)}`)
    expect(trees.sort()).toEqual(whole.trees.map(([x, z]) => `${x.toFixed(1)} ${z.toFixed(1)}`).sort())
    // The licence of the maps goes with every part of them.
    for (const square of squares.values()) expect(square).toMatchObject({ form: 1, credit: 'Somebody', licence: 'ODbL-1.0' })
  })

  it('is there from afar without what nobody could see from there', () => {
    expect(isCity(file)).toBe(true)
    expect(isCity(TOWN)).toBe(false)
    const city = readCity(JSON.parse(JSON.stringify(file)))
    expect([city.count, city.guessed, city.guess]).toEqual([4, 2, 9])
    // The shed of five metres, the path and the square are left out.
    expect(city.far.buildings.map((b) => b.height).sort((a, b) => a - b)).toEqual([9, 12, 97])
    expect(city.far.ways.map((w) => w.kind)).toEqual(['main'])
    expect(city.far.grounds.map((g) => g.kind)).toEqual(['green'])
    // Each square knows its own share of it.
    for (const { middle, far } of city.squares.values())
      for (const { outline } of far.buildings) {
        const [x, z] = boxOf(outline).middle
        expect(Math.max(Math.abs(x - middle[0]), Math.abs(z - middle[1]))).toBeLessThanOrEqual(101)
      }
  })

  it('finds what has a name by what it is picked as in its square', () => {
    const { named } = readCity(file)
    expect([...named.values()].map((b) => b.name)).toEqual(['Shed', 'Tower'])
    for (const [id, building] of named) {
      const [key, index] = placeIn(id)
      expect(readTown(squares.get(key)).buildings[index]).toEqual(building)
    }
    expect([placeIn('-3_0/17'), placeIn('17'), idIn('-3_0', 17), idIn('', 17)]).toEqual([['-3_0', 17], ['', 17], '-3_0/17', '17'])
    expect([fileOf('https://a.example/towns/x.json', '-3_0'), fileOf('x.json?v=2', '1_1')]).toEqual(['https://a.example/towns/x/s-3_0.json', 'x/s1_1.json?v=2'])
  })

  it('lies on the plan of a model that looks another way, squares and all', () => {
    const anchor = { at: [44.501, 11.302] as [number, number], north: 30 }
    const [there, city] = [readTown(TOWN, anchor), readCity(file, anchor)]
    const tower = [...city.named.values()].find((b) => b.name === 'Tower')!
    const same = there.buildings[2]
    tower.outline.forEach(([x, z], i) => expect(Math.hypot(x - same.outline[i][0], z - same.outline[i][1])).toBeLessThan(1e-6))
    const [x, z] = boxOf(tower.outline).middle
    const { middle } = city.squares.get(placeIn([...city.named].find(([, b]) => b === tower)![0])[0])!
    expect(Math.hypot(x - middle[0], z - middle[1])).toBeLessThan(200 * Math.SQRT1_2)
  })

  it('says which squares a view shows and which are about a point', () => {
    const city = readCity(file)
    const all = [...city.squares.keys()]
    const view: [number, number][] = [[10, 10], [60, 10], [60, 60], [10, 60]]
    expect(squaresIn(city, view, [30, 30])[0]).toBe('0_0')
    expect(squaresIn(city, [...view].reverse(), [30, 30])).toEqual(squaresIn(city, view, [30, 30]))
    expect(squaresIn(city, view.map(([x, z]) => [x + 5000, z]), [5000, 0])).toEqual([])
    expect(squaresIn(city, [[-9e3, -9e3], [9e3, -9e3], [9e3, 9e3], [-9e3, 9e3]], [0, 0])).toHaveLength(all.length)
    expect(squaresNear(city, [100, 100], 1)).toContain('0_0')
    expect(squaresNear(city, [100, 100], 1e4)).toHaveLength(all.length)
    expect(squaresNear(city, [9000, 0], 100)).toEqual([])
  })

  it('keeps a tower from afar that stands on very little ground', () => {
    const { city } = cutTown({ ...TOWN, names: undefined, buildings: [[500, 0, 0, 0, ring(0, 0, 9)], [150, 0, 0, 0, ring(40, 0, 9)]] }, 200)
    expect(city.far.buildings.map(([height]) => height)).toEqual([50])
  })

  it('is no larger from afar however many buildings there are', () => {
    const many: TownFile = { ...TOWN, names: undefined, ways: [], grounds: [], trees: [], buildings: Array.from({ length: 15_000 }, (_, i) => [90, 0, 0, 0, ring((i % 150) * 60, Math.floor(i / 150) * 60, 15 + (i % 1000) / 50)]) }
    const { city } = cutTown(many, 1000)
    expect(city.far.buildings.length).toBeLessThanOrEqual(12_000)
    expect(city.far.buildings.length).toBeGreaterThan(11_000)
    expect(city.count).toBe(15_000)
  })

  it('keeps as many as there is room for where all are of one size, the longest of the ways first', () => {
    const [buildings, ways, grounds] = [
      Array.from({ length: 12_001 }, (_, i) => [90, 0, 0, 0, ring((i % 150) * 60, Math.floor(i / 150) * 60, 20)] as TownFile['buildings'][number]),
      Array.from({ length: 5_001 }, (_, i) => [0, 80, [0, i * 20, i ? 3000 : 1000, 0]] as NonNullable<TownFile['ways']>[number]),
      Array.from({ length: 2_001 }, (_, i) => [0, ring((i % 50) * 60, Math.floor(i / 50) * 60, 40)] as NonNullable<TownFile['grounds']>[number]),
    ]
    const { far } = cutTown({ ...TOWN, names: undefined, trees: [], buildings, ways, grounds }, 1000).city
    expect([far.buildings.length, far.ways.length, far.grounds.length]).toEqual([12_000, 5_000, 2_000])
    expect(far.ways.every(([, , line]) => line[2] === 300)).toBe(true)
  })

  it('refuses what is no such file', () => {
    for (const [wrong, why] of [[{ side: 5 }, /"side"/], [{ squares: undefined }, /lacks/], [{ squares: [[0, 0, 1, 0, 0]] }, /do not agree/], [{ squares: [[0, 'x', 1, 0, 0]] }, /five whole numbers/], [{ named: { ...file.named, ids: [] } }, /"named"/]] as const) expect(() => readCity({ ...file, ...wrong } as never)).toThrow(why)
    expect(() => cutTown(TOWN, 20)).toThrow(/100 to 1000/)
  })
})
