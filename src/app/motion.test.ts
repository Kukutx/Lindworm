import { afterEach, describe, expect, it, vi } from 'vitest'

/** The module reads the system setting when it loads, so each test loads it under its own. */
async function load(reduce: boolean) {
  vi.resetModules()
  vi.stubGlobal('matchMedia', () => ({ matches: reduce, addEventListener: () => {} }))
  return import('./motion')
}

describe('lights and bobbing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('flash and swing as usual', async () => {
    const { lit, swing } = await load(false)
    const flashes = Array.from({ length: 20 }, (_, i) => lit(i * 0.05, 2.6, 0.55))
    expect(flashes).toContain(true)
    expect(flashes).toContain(false)
    expect(new Set(Array.from({ length: 20 }, (_, i) => swing(i * 0.1, 1.6).toFixed(2))).size).toBeGreaterThan(5)
  })

  it('hold still when the system asks for less motion: lights stay lit, swings stay at rest', async () => {
    const { lit, reducedMotion, swing } = await load(true)
    expect(reducedMotion()).toBe(true)
    for (let i = 0; i < 20; i++) {
      expect(lit(i * 0.05, 2.6, 0.55)).toBe(true)
      expect(swing(i * 0.1, 1.6)).toBe(0)
      expect(swing(i * 0.1, 3.2, 0, 1)).toBe(1)
    }
  })
})
