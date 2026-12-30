import { describe, expect, it } from 'vitest'
import type { Drawn } from './plan'
import { heightsKnown, makeTown, readTown, type TownFile } from './town'

const shape = (points: [number, number][], properties: Record<string, unknown> = {}, closed = true, holes?: [number, number][][]) => ({ points, closed, properties, ...(holes ? { holes } : {}) }) as unknown as Drawn
const square = (x: number, z: number, side: number, properties = {}) => shape([[x, z], [x + side, z], [x + side, z + side], [x, z + side]], properties)
const options = { title: 'Test', credit: 'Nobody', origin: [44.5, 11.3] as [number, number] }

describe('makeTown', () => {
  it('says how it knows each height', () => {
    const file = makeTown({ buildings: [square(0, 0, 10, { height: 24.3 }), square(20, 0, 10, { num_floors: 5 }), square(40, 0, 10)] }, options)
    expect(heightsKnown(file)).toEqual({ measured: 1, storeys: 1, guessed: 1 })
    expect(readTown(file).buildings.map((b) => [b.known, b.height])).toEqual(expect.arrayContaining([['measured', 24.3], ['storeys', 16], ['guessed', 9]]))
  })
  it('takes a building in its pieces, where the map has them', () => {
    const file = makeTown({ buildings: [square(0, 0, 30, { has_parts: true, height: 40 }), square(100, 0, 30, { has_parts: true, height: 12 })], parts: [square(5, 5, 10, { height: 40 })] }, options)
    expect(readTown(file).buildings.map((b) => b.height).sort()).toEqual([12, 40])
  })
  it('keeps what lies within its radius: water and ways cut at the edge, buildings whole', () => {
    const file = makeTown({ buildings: [square(0, 0, 10), square(500, 0, 10)], grounds: [square(-300, -300, 600, { class: 'water' })], ways: [shape([[-400, 0], [400, 0]], { class: 'primary' }, false)] }, { ...options, radius: 100 })
    const town = readTown(file)
    expect(town.buildings).toHaveLength(1)
    expect(Math.max(...town.grounds[0].outline.map(([x, z]) => Math.hypot(x, z)))).toBeLessThanOrEqual(100.2)
    expect(town.ways[0].points.map(([x]) => Math.round(x))).toEqual([-100, 100])
  })
  it('leaves out what is under the ground', () => {
    const file = makeTown({ buildings: [square(0, 0, 10, { is_underground: true })], ways: [shape([[0, 0], [9, 0]], { class: 'primary', tunnel: 'yes' }, false)] }, options)
    expect([file.buildings.length, file.ways!.length]).toEqual([0, 0])
  })
  it('keeps names and courtyards', () => {
    const court: [number, number][] = [[5, 5], [15, 5], [15, 15], [5, 15]]
    const town = readTown(makeTown({ buildings: [shape([[0, 0], [20, 0], [20, 20], [0, 20]], { name: 'Palazzo' }, true, [court])] }, options))
    expect(town.buildings[0].name).toBe('Palazzo')
    expect(town.buildings[0].holes).toHaveLength(1)
  })
})

describe('readTown', () => {
  const file: TownFile = { form: 1, title: 'T', credit: 'C', origin: [44.5, 11.3], unit: 0.1, buildings: [[90, 0, 0, 0, [0, 0, 100, 0, 0, 100, -100, 0]]], trees: [0, 0, 10, 0] }
  it('reads metres on its own plan', () => {
    const town = readTown(file)
    expect(town.buildings[0]).toMatchObject({ height: 9, foot: 0, known: 'measured', kind: 'house', outline: [[0, 0], [10, 0], [10, 10], [0, 10]] })
    expect(town.trees).toEqual([[0, 0], [1, 0]])
  })
  it('lies where it belongs around a model with an origin of its own', () => {
    // A thousandth of a degree south of the town's origin: the town lies 111 m to the north, which is up.
    const [[x, z]] = readTown(file, { at: [44.499, 11.3] }).trees
    expect(x).toBeCloseTo(0, 1)
    expect(z).toBeCloseTo(-111, 0)
  })
  it('turns with a model whose far side looks east', () => {
    // East of the model's origin is up, north is to the left; the town's own east runs up too.
    const [a, b] = readTown(file, { at: [44.499, 11.3], north: 90 }).trees
    expect(a[0]).toBeCloseTo(-111, 0)
    expect(b[0] - a[0]).toBeCloseTo(0, 6)
    expect(b[1] - a[1]).toBeCloseTo(-1, 6)
  })
  it.each([
    [{}, /no "buildings"/],
    [{ ...file, form: 2 }, /form 1, not 2/],
    [{ ...file, unit: 0 }, /"unit"/],
    [{ ...file, origin: [1] }, /"origin"/],
    [{ ...file, buildings: [[90, 0, 0, 9, [0, 0]]] }, /no kind 9/],
    [{ ...file, trees: [1] }, /trees: expected pairs/],
  ])('refuses what is no town: %#', (value, message) => {
    expect(() => readTown(value)).toThrow(message)
  })
})
