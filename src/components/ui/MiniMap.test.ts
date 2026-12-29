import { describe, expect, it, vi } from 'vitest'

// Text checks for the drawing: the map's dots are drawn every frame outside React, which the tests have no DOM for.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const source = fs.readFileSync(new URL('./MiniMap.tsx', import.meta.url), 'utf8')

describe("the network map's trucks", () => {
  it('are dotted, frame by frame, in the colour the lists give their carrier as it is then', async () => {
    // Within the drawing of a frame, each mark's place and colour, asked for anew.
    const from = source.indexOf('    const draw = () => {')
    const to = source.indexOf('}, [open, fits, dark, map])')
    expect(from).toBeGreaterThan(0)
    expect(to).toBeGreaterThan(from)
    const draw = source.slice(from, to)
    expect(draw).toContain('const at = map.mark(i, dark)')
    expect(draw).toContain("dot.setAttribute('fill', at.fill)")
    expect(source).toContain("const dark = useStore((s) => s.theme) === 'dark'")
    const { map, carrierFill } = await import('../../domains/warehouse/panels/map')
    const { world } = await import('../../domains/warehouse/sim/world')
    expect(map.marks()).toBe(world.trucks.length)
    world.trucks.forEach((t, i) => {
      for (const dark of [false, true]) expect(map.mark(i, dark)).toEqual(t.phase === 'scheduled' ? null : { x: t.x, z: t.z, fill: carrierFill(t.carrier, dark) })
    })
  })

  it("take a carrier's colour as it is now: one a deployment adds or changes later too, lightened on the dark theme", async () => {
    vi.resetModules()
    await import('../../testing/warehouse')
    const { CARRIERS, registerCarrier } = await import('../../domains/warehouse/data/catalog')
    const { DARK_SURFACES, contrast, dotStyle } = await import('./contrast')
    const { carrierFill } = await import('../../domains/warehouse/panels/map')
    for (const carrier of Object.values(CARRIERS)) {
      expect(carrierFill(carrier.id, false), carrier.name).toBe(carrier.color)
      expect(carrierFill(carrier.id, true), carrier.name).toBe((dotStyle(carrier.color) as Record<string, string>)['--dot-dark'])
      expect(contrast(carrierFill(carrier.id, true), DARK_SURFACES['--color-card']), carrier.name).toBeGreaterThanOrEqual(3)
    }
    // Bluepeak's navy as it is sinks into the dark card.
    expect(contrast(CARRIERS.bluepeak.color, DARK_SURFACES['--color-card'])).toBeLessThan(1.5)
    // Changed after the map first drew: its new colour, in light and lightened in dark, as the lists have it.
    const was = carrierFill('bluepeak', true)
    registerCarrier('bluepeak', { name: 'Bluepeak', color: '#5a0f0f' })
    expect(carrierFill('bluepeak', false)).toBe('#5a0f0f')
    expect(carrierFill('bluepeak', true)).not.toBe(was)
    expect(carrierFill('bluepeak', true)).toBe((dotStyle('#5a0f0f') as Record<string, string>)['--dot-dark'])
    expect(contrast(carrierFill('bluepeak', true), DARK_SURFACES['--color-card'])).toBeGreaterThanOrEqual(3)
  })
})
