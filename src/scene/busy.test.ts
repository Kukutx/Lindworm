import { describe, expect, it } from 'vitest'
import { BusyGround } from './busy'

const area = { x0: 0, z0: 0, x1: 60, z1: 60 }
const cart = { run: '', kind: 'cart', wide: 1 }
/** The figure at a spot. */
const at = (ground: BusyGround, what: 'passes' | 'minutes', x: number, z: number, kind: string | null = null) => ground.sum(what, kind)[Math.floor(z / ground.cell) * ground.across + Math.floor(x / ground.cell)]

describe('where it has been busy', () => {
  it('counts each time something comes through, and not again while it stands there', () => {
    const ground = new BusyGround(area)
    let clock = 0
    const go = (x: number, z = 30) => ground.take(1, clock++, { ...cart, x, z }, 5)
    for (let round = 0; round < 3; round++) for (const x of [5, 15, 25, 35, 45, 55]) go(x)
    // There and back three times: the last way back is not made.
    expect(at(ground, 'passes', 30, 30)).toBe(5)
    expect(at(ground, 'passes', 30, 40)).toBe(0)
    for (let i = 0; i < 20; i++) go(55.2 + (i % 2) * 0.1)
    expect(at(ground, 'passes', 55.2, 30)).toBeLessThanOrEqual(4)
    expect(at(ground, 'minutes', 55.2, 30)).toBeGreaterThan(18)
    // What was there from the start has not come by.
    const still = new BusyGround(area)
    for (let i = 0; i < 9; i++) still.take(1, i, { ...cart, x: 5, z: 5 }, 5)
    expect([at(still, 'passes', 5, 5), at(still, 'minutes', 5, 5)]).toEqual([0, 8])
    expect(still.moved).toEqual([])
  })

  it('shares the minutes out over the way, as wide as the thing is', () => {
    const ground = new BusyGround(area)
    ground.take(1, 0, { ...cart, wide: 4, x: 0.5, z: 30 }, 5)
    ground.take(1, 1, { ...cart, wide: 4, x: 59.5, z: 30 }, 5)
    // Four metres of the 59 are over a spot for four fifty-ninths of the minute.
    expect(at(ground, 'minutes', 30, 30)).toBeCloseTo(4 / 59, 1)
    expect(at(ground, 'passes', 30, 31.5)).toBe(1)
    expect(at(ground, 'passes', 30, 33)).toBe(0)
  })

  it('draws no way where none is known: over a gap, to another place, past a time out of sight, off the ground', () => {
    const ground = new BusyGround(area)
    const a = { ...cart, x: 5, z: 5 }
    const b = { ...cart, x: 55, z: 5 }
    ground.take(1, 0, a, 5)
    ground.take(1, 9, b, 5)
    ground.take(2, 0, a, 5)
    ground.take(2, 1, { ...b, run: 'elsewhere' }, 5)
    ground.take(3, 0, a, 5)
    ground.take(3, 1, null, 5)
    ground.take(3, 2, b, 5)
    expect(ground.moved).toEqual([])
    ground.take(4, 0, { ...cart, x: -50, z: 5 }, 5)
    ground.take(4, 1, { ...cart, x: -10, z: 5 }, 5)
    expect(ground.moved).toEqual([])
  })

  it('goes round the corners of a way that is known', () => {
    const ground = new BusyGround(area)
    ground.take(1, 0, { ...cart, x: 10, z: 10 }, 5)
    ground.take(1, 1, { ...cart, x: 50, z: 50 }, 5, () => [{ x: 50, z: 10 }])
    expect([at(ground, 'passes', 49.9, 10), at(ground, 'passes', 30, 30)]).toEqual([1, 0])
  })

  it('tells the kinds apart, and names the busiest spots, none beside another', () => {
    const ground = new BusyGround(area)
    for (let i = 0; i < 12; i++) ground.take(1, i, { ...cart, x: i % 2 ? 20 : 10, z: 10 }, 5)
    for (let i = 0; i < 3; i++) ground.take(2, i, { ...cart, kind: 'bus', wide: 3, x: 10 + i * 20, z: 50 }, 5)
    expect(ground.moved).toEqual(['bus', 'cart'])
    expect(at(ground, 'passes', 15, 10, 'bus')).toBe(0)
    expect(at(ground, 'passes', 15, 10, 'cart')).toBe(11)
    const all = ground.sum('passes', null)
    const tops = ground.tops(all)
    expect(Math.abs(tops[0].z - 10)).toBeLessThan(1)
    expect(tops[0].value).toBe(11)
    for (const [i, a] of tops.entries()) for (const b of tops.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(9)
    // Of one part of the ground: its own busiest spots, and the colours by its own figures.
    const south = { ...area, z0: 40 }
    expect(ground.tops(all, south).length).toBeGreaterThan(1)
    expect(ground.tops(all, south).every((p) => p.value === 1 && p.z > 45)).toBe(true)
    expect([ground.strongest(all), ground.strongest(all, south)]).toEqual([11, 1])
    expect(ground.tops(ground.sum('passes', 'nobody'))).toEqual([])
  })

  it('is not led by one square far above all others', () => {
    const ground = new BusyGround(area)
    const values = new Float32Array(ground.across * ground.down).map((_, i) => (i === 7 ? 5000 : i < 100 ? 10 : 0))
    expect(ground.strongest(values)).toBe(10)
    expect(ground.strongest(new Float32Array(values.length))).toBe(0)
  })
})
