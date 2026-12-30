import { describe, expect, it } from 'vitest'
import type { Point } from './outline'
import { meet, Shade, type Block } from './shade'

const box = (x: number, z: number, w: number, d: number, height: number, more: Partial<Block> = {}): Block => ({ outline: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], height, ...more })
const tilt = (degrees: number): [number, number, number] => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180), 0]

describe('meet', () => {
  const block = box(10, -5, 10, 10, 20)
  it('meets a wall, a roof and nothing', () => {
    expect(meet(block, [0, 5, 0], [1, 0, 0], 0, Infinity)).toEqual({ t: 10, roof: false })
    expect(meet(block, [15, 50, 0], [0.1, -1, 0], 0, Infinity)).toMatchObject({ roof: true, t: 30 })
    expect(meet(block, [0, 30, 0], [1, 0, 0], 0, Infinity)).toBeNull()
    expect(meet(block, [0, 5, 0], [-1, 0, 0], 0, Infinity)).toBeNull()
  })
  it('lets light through under what stands clear of the ground, and through a courtyard', () => {
    expect(meet({ ...block, foot: 8 }, [0, 5, 0], [1, 0, 0], 0, Infinity)).toBeNull()
    const court: Point[] = [[12, -3], [18, -3], [18, 3], [12, 3]]
    expect(meet({ ...block, holes: [court] }, [15, 1, 0], [0.01, 1, 0], 0, Infinity)).toBeNull()
  })
})

describe('Shade', () => {
  const shade = new Shade([box(100, -10, 20, 20, 30), box(-60, -10, 20, 20, 10), box(300, -200, 5, 400, 90)])
  it('keeps the sun from a point as long as it stands below a roof', () => {
    // The first is 30 m high and 100 m away; the last 90 m high and 300 m away: both end at 16.7 degrees.
    expect(shade.reaches([0, 0, 0], tilt(16))).toBe(false)
    expect(shade.reaches([0, 0, 0], tilt(17.5))).toBe(true)
    expect(shade.reaches([0, 0, 0], tilt(-2))).toBe(false)
  })
  it('meets the roof of the highest there is, and of all where all are as high', () => {
    const same = new Shade([box(0, 0, 10, 10, 9), box(40, 0, 10, 10, 9)])
    expect(same.cast([-20, 120, -20], [25 / 111, -1, 25 / 111])).toMatchObject({ index: 0, roof: true })
    // Beside it the way down ends on its wall.
    expect(same.cast([-20, 9, 5], [1, -0.2, 0])).toMatchObject({ index: 0, roof: false })
  })
  it('counts a building that is only being tried out', () => {
    expect(shade.reaches([0, 0, 0], tilt(45), [box(10, -5, 10, 10, 30)])).toBe(false)
  })
  it('says what a pointer from above points at', () => {
    expect(shade.cast([110, 500, 0], [0.001, -1, 0])).toMatchObject({ index: 0, roof: true })
    expect(shade.cast([50, 500, 0], [0.001, -1, 0])).toBeNull()
    expect(shade.over(-50, 0)).toEqual([1])
    expect(shade.over(0, 0)).toEqual([])
  })
  it('finds the same as looking at every block, whichever way', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const blocks = Array.from({ length: 400 }, () => box(random() * 1000 - 500, random() * 1000 - 500, 4 + random() * 60, 4 + random() * 60, 3 + random() * 60))
    const many = new Shade(blocks)
    for (let i = 0; i < 400; i++) {
      const from: [number, number, number] = [random() * 1000 - 500, random() * 90, random() * 1000 - 500]
      const way: [number, number, number] = [random() - 0.5, random() - 0.5, random() - 0.5]
      const end = way[1] > 0 ? (many.top - from[1]) / way[1] : -from[1] / way[1]
      const slow = blocks.map((b) => meet(b, from, way, 1e-6, end)?.t ?? Infinity).reduce((a, b) => Math.min(a, b))
      expect(many.cast(from, way)?.t ?? Infinity).toBeCloseTo(slow, 6)
    }
  })
})
