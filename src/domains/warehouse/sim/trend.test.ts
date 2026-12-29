import { beforeEach, describe, expect, it, vi } from 'vitest'

// The readings live in the module, so each test loads its own.
async function fresh() {
  vi.resetModules()
  const { world } = await import('./world')
  const { primeWorld } = await import('./simulation')
  const { SITE_ORDER } = await import('../data/sites')
  const trend = await import('./trend')
  primeWorld()
  return { world, SITE_ORDER, ...trend }
}

describe('KPI changes', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('claims no change before the view has read anything, nor while the world still holds the demo numbers', () => {
    const { world, recordTrend, changeOf } = ctx
    expect(changeOf(['WH-01'])).toBeUndefined()
    world.link = 'connecting'
    recordTrend()
    expect(changeOf(['WH-01'])).toBeUndefined()
  })

  it('measures what moved since the first reading, signed, and says when that was', () => {
    const { world, recordTrend, changeOf } = ctx
    world.clock = 9 * 60 + 40.5
    recordTrend()
    expect(changeOf(['WH-01'])).toEqual({ since: 9 * 60 + 40, stock: 0, onSite: 0, onTime: 0 })

    world.sites['WH-01'].stock -= 7
    world.sites['WH-01'].onTime += 0.3
    world.clock += 12
    recordTrend()
    expect(changeOf(['WH-01'])).toMatchObject({ since: 9 * 60 + 40, stock: -7, onTime: 0.3 })
    // Another site has not moved.
    expect(changeOf(['WH-02'])).toMatchObject({ stock: 0, onTime: 0 })
  })

  it('adds the sites up for the network and averages their on-time, not just the first site', () => {
    const { world, recordTrend, changeOf, totalOf, SITE_ORDER } = ctx
    recordTrend()
    const last = SITE_ORDER[SITE_ORDER.length - 1]
    world.sites[SITE_ORDER[0]].stock += 4
    world.sites[last].stock += 6
    world.sites[last].onTime += SITE_ORDER.length * 0.2
    expect(changeOf(SITE_ORDER)).toMatchObject({ stock: 10, onTime: 0.2 })
    const one = totalOf(['WH-01'])!
    const all = totalOf(SITE_ORDER)!
    expect(all.stock).toBe(SITE_ORDER.reduce((a, id) => a + world.sites[id].stock, 0))
    expect(all.onTime).toBeCloseTo(SITE_ORDER.reduce((a, id) => a + world.sites[id].onTime, 0) / SITE_ORDER.length)
    expect(one.stock).toBe(world.sites['WH-01'].stock)
  })

  it('looks back one hour of the clock at most, and starts again if the clock goes back', () => {
    const { world, recordTrend, changeOf, TREND_MINUTES } = ctx
    const start = Math.floor(world.clock)
    for (let m = 0; m <= TREND_MINUTES + 15; m++) {
      world.clock = start + m
      recordTrend()
    }
    expect(changeOf(['WH-01'])!.since).toBe(start + 15)

    world.clock = start - 30
    recordTrend()
    expect(changeOf(['WH-01'])!.since).toBe(start - 30)
  })

  it('counts trucks on a bay or pulling onto one', () => {
    const { world, recordTrend, changeOf, kpisOf } = ctx
    recordTrend()
    const before = kpisOf('WH-01').onSite
    const truck = world.trucks.find((t) => t.siteId === 'WH-01' && t.phase !== 'working' && t.phase !== 'docking')!
    truck.phase = 'docking'
    expect(kpisOf('WH-01').onSite).toBe(before + 1)
    expect(changeOf(['WH-01'])!.onSite).toBe(1)
  })
})
