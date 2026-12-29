import { describe, expect, it } from 'vitest'
import { aim } from './tap'

/** What there is at a point: a thing `r` px across its middle at (x, y), over something else or nothing. */
const scene = (x: number, y: number, r: number, behind: 'other' | null = null) => (px: number, py: number) => (Math.hypot(px - x, py - y) <= r ? 'thing' : behind)

describe('a finger on the scene', () => {
  it('picks what is under it, wherever else there is something', () => {
    expect(aim(100, 100, () => 'thing', false)).toEqual([100, 100])
  })

  it('picks a small thing beside it, within the 44 px of a control', () => {
    for (const [dx, dy] of [[15, 0], [-12, 9], [0, -20], [14, 14]]) {
      const [x, y] = aim(100, 100, scene(100 + dx, 100 + dy, 6), false)
      expect(Math.hypot(x - 100 - dx, y - 100 - dy)).toBeLessThanOrEqual(6)
    }
    expect(aim(100, 100, scene(140, 100, 6), false)).toEqual([100, 100])
  })

  it('takes the nearest of two', () => {
    const [a, b] = [scene(112, 100, 6), scene(82, 100, 6)]
    expect(aim(100, 100, (x, y) => a(x, y) ?? b(x, y), false)[0]).toBeGreaterThan(100)
  })

  it('reaches half as far from a building or a rack, which may have been meant', () => {
    expect(aim(100, 100, scene(110, 100, 5, 'other'), false)).not.toEqual([100, 100])
    expect(aim(100, 100, scene(121, 100, 5, 'other'), false)).toEqual([100, 100])
  })

  it('leaves a place pressed on the whole network to be the place', () => {
    expect(aim(100, 100, scene(108, 100, 6, 'other'), true)).toEqual([100, 100])
  })
})
