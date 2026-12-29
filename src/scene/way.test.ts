import { describe, expect, it } from 'vitest'
import { ribbonOf, trailOf, type Sample } from './way'

const RULE = { gap: 1, near: 1, least: 1 }
/** Samples every tenth of a minute through points [minute, x, z], straight on in between. */
function drive(points: [at: number, x: number, z: number][], run = ''): Sample[] {
  const out: Sample[] = []
  for (let i = 1; i < points.length; i++) {
    const [[t0, x0, z0], [t1, x1, z1]] = [points[i - 1], points[i]]
    const n = Math.round((t1 - t0) * 10)
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push({ at: t0 + (k / n) * (t1 - t0), x: x0 + ((x1 - x0) * k) / n, y: 0, z: z0 + ((z1 - z0) * k) / n, run })
  }
  return out
}

describe('the way a thing has come', () => {
  it('is nothing for one that has stood still, however long', () => {
    expect(trailOf(drive([[0, 5, 5], [30, 5, 5]]), RULE)).toBeNull()
    expect(trailOf([], RULE)).toBeNull()
  })

  it('says where it stood and for how long, and not where it only went by', () => {
    const { lines, stops } = trailOf(drive([[0, 0, 0], [1, 20, 0], [6, 20, 0], [7, 40, 0], [8, 60, 0]]), RULE)!
    expect(lines).toHaveLength(1)
    expect(lines[0][0].x).toBe(0)
    expect(lines[0].at(-1)!.x).toBeCloseTo(60)
    expect(stops).toHaveLength(1)
    expect(stops[0].x).toBeCloseTo(20, 0)
    expect(stops[0].minutes).toBeCloseTo(5, 0)
    expect(stops[0].now).toBe(false)
  })

  it('adds up the times it came back to one place, and knows where it stands now', () => {
    const { stops } = trailOf(drive([[0, 0, 0], [2, 0, 0], [3, 20, 0], [5, 20, 0], [6, 0, 0], [9, 0, 0]]), RULE)!
    expect(stops.map((s) => [Math.round(s.x), Math.round(s.minutes), s.now])).toEqual([
      [0, 5, true],
      [20, 2, false],
    ])
  })

  it('draws no way through what was not seen, nor from one visit or building to the next', () => {
    const early = drive([[0, 0, 0], [1, 20, 0]])
    const late = drive([[10, 100, 0], [11, 120, 0]])
    const split = trailOf([...early, ...late], RULE)!
    expect(split.lines.map((l) => [l[0].x, Math.round(l.at(-1)!.x)])).toEqual([[0, 20], [100, 120]])
    expect(split.stops).toEqual([])
    const moved = trailOf([...drive([[0, 0, 0], [1, 20, 0]], 'a'), ...drive([[1.1, 100, 0], [2, 120, 0]], 'b')], RULE)!
    expect(moved.lines).toHaveLength(2)
  })
})

describe('its ribbon', () => {
  const widthAt = (lines: Sample[][]) => {
    const p = ribbonOf(lines, 1, 0, 10).getAttribute('position')
    return Array.from({ length: p.count / 2 }, (_, i) => Math.hypot(p.getX(i * 2) - p.getX(i * 2 + 1), p.getZ(i * 2) - p.getZ(i * 2 + 1)))
  }
  it('keeps its width along a straight way and round a corner, and does not tear where it turns back', () => {
    for (const w of widthAt([drive([[0, 0, 0], [1, 10, 0]])])) expect(w).toBeCloseTo(1)
    for (const w of widthAt([drive([[0, 0, 0], [1, 10, 0], [2, 10, 10]])])) expect(w).toBeLessThan(1.5)
    for (const w of widthAt([drive([[0, 0, 0], [1, 10, 0], [2, 0, 0]])])) expect(w).toBeCloseTo(1)
  })
  it('is plainer the newer it is', () => {
    const color = ribbonOf([drive([[0, 0, 0], [10, 10, 0]])], 1, 0, 10).getAttribute('color')
    expect(color.getW(0)).toBeLessThan(color.getW(color.count - 1))
  })
})
