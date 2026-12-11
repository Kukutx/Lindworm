import { describe, expect, it } from 'vitest'
import { CARRIERS } from '../../data/catalog'
import { DARK_SURFACES, contrast, darkDot, dotStyle } from './contrast'

// Text checks: the map's dots are drawn every frame outside React, which the tests have no DOM for.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const source = fs.readFileSync(new URL('./MiniMap.tsx', import.meta.url), 'utf8')

describe("the network map's trucks", () => {
  it('are dotted in the colour the lists give their carrier, lightened on the dark theme', () => {
    const draw = source.slice(source.indexOf('const fill = new Map('), source.indexOf('}, [open, fits, dark])'))
    expect(draw).toContain("new Map(Object.values(CARRIERS).map((c) => [c.id, dark ? darkDot(c.color) : c.color]))")
    expect(draw).toContain("dot.setAttribute('fill', fill.get(t.carrier)")
    expect(source).toContain("const dark = useStore((s) => s.theme) === 'dark'")
    for (const carrier of Object.values(CARRIERS)) {
      expect(darkDot(carrier.color), carrier.name).toBe((dotStyle(carrier.color) as Record<string, string>)['--dot-dark'])
      expect(contrast(darkDot(carrier.color), DARK_SURFACES['--color-card']), carrier.name).toBeGreaterThanOrEqual(3)
    }
    // Bluepeak's navy as it is sinks into the dark card.
    expect(contrast(CARRIERS.bluepeak.color, DARK_SURFACES['--color-card'])).toBeLessThan(1.5)
  })
})
