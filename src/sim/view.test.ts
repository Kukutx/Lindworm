import { describe, expect, it, vi } from 'vitest'

describe('site roll-ups', () => {
  it('count a forklift on its way back to charge as not working, as the Forklifts tab calls it Returning', async () => {
    vi.resetModules()
    const { world } = await import('./world')
    const { primeWorld } = await import('./simulation')
    const { siteStats } = await import('./view')
    primeWorld()
    const f = world.forklifts[0]
    f.state = 'toWork'
    const working = siteStats(f.siteId).working
    f.state = 'toCharger'
    expect(siteStats(f.siteId).working).toBe(working - 1)
    f.state = 'charging'
    expect(siteStats(f.siteId).working).toBe(working - 1)
  })
})
