import { describe, expect, it } from 'vitest'
import { Shade } from './shade'
import { blockOf, daily, hoursOf, litAt, stretches, SunMap, type Trial } from './sunlight'

const BOLOGNA = { at: [44.4938, 11.3426] as [number, number] }
const winter = daily({ date: '2026-12-21', zone: 'Europe/Rome' }, BOLOGNA)
const empty = new Shade([])
const plain: Trial = { x: 0, z: 60, width: 30, depth: 20, height: 40, turn: 0 }

describe('a day of sun', () => {
  it('is as long as the day on open ground', () => {
    // 8 h 49 min from edge to edge; to the sun itself, without its edge and bent light, some twelve minutes less.
    expect(hoursOf(litAt(empty, [0, 0, 0], winter))).toBeCloseTo(8.6, 1)
    expect(stretches(winter, litAt(empty, [0, 0, 0], winter))).toHaveLength(1)
  })
  it('is cut at noon by what stands to the south, and not by what stands to the north', () => {
    const south = litAt(empty, [0, 0, 0], winter, [blockOf(plain)])
    const cut = stretches(winter, south)
    expect(cut).toHaveLength(2)
    expect(cut[0][1]).toBeLessThan(12 * 60 + 10)
    expect(cut[1][0]).toBeGreaterThan(12 * 60 + 10)
    expect(hoursOf(litAt(empty, [0, 0, 0], winter, [blockOf({ ...plain, z: -60 })]))).toBe(hoursOf(litAt(empty, [0, 0, 0], winter)))
  })
})

describe('blockOf', () => {
  it('turns a building about its middle', () => {
    const { outline } = blockOf({ ...plain, z: 0, turn: 90 })
    const xs = outline.map(([x]) => Math.round(x))
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-10, 10])
  })
})

describe('SunMap', () => {
  const town = new Shade([blockOf({ x: 30, z: 0, width: 20, depth: 20, height: 25, turn: 10 })])
  const map = new SunMap(town, winter, [0, 0], 24, 6)
  while (map.work(1000));

  it('says for each cell what a look from there says', () => {
    for (const i of [0, 100, 300, 575]) {
      const [x, z] = map.at(i)
      expect(map.hours[i]).toBeCloseTo(hoursOf(litAt(town, [x, 0.1, z], winter)), 5)
    }
  })
  it('says the same of a town of all kinds of blocks, each with corners, courtyards and arcades of its own', () => {
    // Numbers that look like chance and are the same each time.
    let seed = 7
    const some = (from: number, to: number) => from + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (to - from)
    const blocks = Array.from({ length: 60 }, (_, i) => {
      const block = blockOf({ x: some(-150, 150), z: some(-150, 150), width: some(8, 40), depth: some(8, 40), height: some(5, 60), turn: some(0, 90) })
      const [ax, az] = block.outline[0]
      const [cx, cz] = block.outline[2]
      const middle = [(ax + cx) / 2, (az + cz) / 2]
      return { ...block, ...(i % 3 === 0 ? { holes: [block.outline.map(([x, z]) => [middle[0] + (x - middle[0]) * 0.6, middle[1] + (z - middle[1]) * 0.6] as [number, number])] } : {}), ...(i % 5 === 0 ? { foot: 4 } : {}) }
    })
    const shade = new Shade(blocks)
    const map = new SunMap(shade, winter, [3.3, -2.1], 32, 5)
    while (map.work(1000));
    for (let i = 0; i < map.hours.length; i += 5) {
      const [x, z] = map.at(i)
      if (shade.over(x, z).length) expect(map.hours[i]).toBeNaN()
      else expect(map.hours[i], `cell ${i}`).toBeCloseTo(hoursOf(litAt(shade, [x, 0.1, z], winter)), 5)
    }
  })
  it('has a picture of the whole square from the first look on', () => {
    const early = new SunMap(town, winter, [0, 0], 24, 6)
    early.work(0)
    expect(early.done).toBe(false)
    expect(early.share).toBeGreaterThan(0)
    expect(Array.from(early.hours).filter(Number.isNaN)).toHaveLength(Array.from(map.hours).filter(Number.isNaN).length)
  })
  it('leaves out where a building stands', () => {
    const under = Array.from(map.hours, (h, i) => ({ h, at: map.at(i) })).filter(({ at }) => town.over(...at).length)
    expect(under.length).toBeGreaterThan(0)
    expect(under.every(({ h }) => Number.isNaN(h))).toBe(true)
  })
  it('knows what a building takes away, the same as counting again with it', () => {
    // Off the cells' middles: of one on its very wall there are two opinions.
    const trial = { ...plain, x: 1.3, turn: 12 }
    map.try(trial)
    for (let i = 0; i < map.hours.length; i += 7) {
      if (Number.isNaN(map.hours[i])) continue
      const [x, z] = map.at(i)
      expect(map.taken[i], `cell ${i}`).toBeCloseTo(map.hours[i] - hoursOf(litAt(town, [x, 0.1, z], winter, [blockOf(trial)])), 5)
    }
    expect(Math.max(...map.taken)).toBeGreaterThan(1)
    map.try(null)
    expect(Math.max(...map.taken)).toBe(0)
  })
})
