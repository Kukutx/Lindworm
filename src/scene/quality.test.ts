import { describe, expect, it } from 'vitest'
import { GOVERNOR, Governor, TIERS, isQualityMode } from './quality'

/** Runs the governor at a steady frame rate for a while; returns every tier change it made. */
function run(g: Governor, fps: number, seconds: number) {
  const changes: string[] = []
  for (let i = 0; i < fps * seconds; i++) {
    const next = g.frame(1 / fps)
    if (next) changes.push(next)
  }
  return changes
}

describe('quality tiers', () => {
  it('get cheaper step by step', () => {
    expect(TIERS.high.dpr).toBeGreaterThan(TIERS.medium.dpr)
    expect(TIERS.medium.dpr).toBeGreaterThan(TIERS.low.dpr)
    expect(TIERS.high.shadowMap).toBeGreaterThan(TIERS.medium.shadowMap)
    expect(TIERS.low.shadowMap).toBe(0)
    expect(TIERS.low.dpr).toBe(1)
  })

  it('recognise their names', () => {
    expect(['auto', 'high', 'medium', 'low'].every(isQualityMode)).toBe(true)
    expect(isQualityMode('ultra')).toBe(false)
    expect(isQualityMode(undefined)).toBe(false)
  })
})

describe('quality governor', () => {
  it('leaves a smooth view alone', () => {
    const g = new Governor('high')
    expect(run(g, 60, 120)).toEqual([])
    expect(g.quality).toBe('high')
  })

  it('steps down within seconds when frames are slow, as far as it takes', () => {
    const g = new Governor('high')
    const changes = run(g, 25, GOVERNOR.settle + GOVERNOR.slowSeconds + 2)
    expect(changes).toEqual(['medium'])
    // Still slow: after settling it goes down again, and then has nowhere left to go.
    expect(run(g, 25, 60)).toEqual(['low'])
    expect(run(g, 25, 60)).toEqual([])
  })

  it('does not judge the hitch that follows its own change', () => {
    const g = new Governor('high')
    run(g, 25, GOVERNOR.settle + GOVERNOR.slowSeconds + 1)
    expect(g.quality).toBe('medium')
    // Slow for less than the settling time: ignored.
    expect(run(g, 20, GOVERNOR.settle - 1)).toEqual([])
    expect(g.quality).toBe('medium')
  })

  it('ignores pauses: a hidden tab or a long task is not a slow frame', () => {
    const g = new Governor('high')
    run(g, 60, GOVERNOR.settle + 1)
    for (let i = 0; i < 50; i++) expect(g.frame(2)).toBeNull()
    for (let i = 0; i < 50; i++) expect(g.frame(0)).toBeNull()
    expect(g.frame(Number.NaN)).toBeNull()
    expect(g.quality).toBe('high')
  })

  it('climbs back when there is headroom, one tier at a time', () => {
    const g = new Governor('low')
    const changes = run(g, 60, GOVERNOR.settle + GOVERNOR.patience + 2)
    expect(changes).toEqual(['medium'])
    expect(run(g, 60, GOVERNOR.settle + GOVERNOR.patience + 2)).toEqual(['high'])
    expect(run(g, 60, 120)).toEqual([])
  })

  it('never goes above its ceiling', () => {
    const g = new Governor('high', 'medium')
    expect(g.quality).toBe('medium')
    expect(run(g, 60, 300)).toEqual([])
    expect(g.quality).toBe('medium')
  })

  it('learns from a step up that does not hold, instead of flapping', () => {
    const g = new Governor('medium')
    // A machine that manages 60 on medium and 30 on high.
    const fpsAt = () => (g.quality === 'high' ? 30 : 60)
    const changes: string[] = []
    let raises = 0
    for (let t = 0; t < 30 * 60; ) {
      const fps = fpsAt()
      const next = g.frame(1 / fps)
      t += 1 / fps
      if (next) {
        changes.push(next)
        if (next === 'high') raises++
      }
    }
    // Half an hour: it tries a few times, further and further apart, not every few seconds.
    expect(raises).toBeGreaterThanOrEqual(2)
    expect(raises).toBeLessThanOrEqual(7)
    // It spends nearly all of that time on the tier that works.
    expect(g.quality).toBe('medium')
  })
})
