import { describe, expect, it } from 'vitest'
import { CARRIERS } from '../../data/catalog'
import { DARK_SURFACES, contrast, darkCarrier, dotStyle } from './contrast'

// Text checks: the map's dots are drawn every frame outside React, which the tests have no DOM for.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const source = fs.readFileSync(new URL('./MiniMap.tsx', import.meta.url), 'utf8')

describe("the network map's trucks", () => {
  it('are dotted in the colour the lists give their carrier, lightened on the dark theme', () => {
    // The drawing effect, from its colours to its dependencies: drawn again when the theme changes.
    const from = source.indexOf('const fill = new Map(')
    const to = source.indexOf('}, [open, fits, dark])')
    expect(from).toBeGreaterThan(0)
    expect(to).toBeGreaterThan(from)
    expect(source.slice(source.lastIndexOf('useEffect(', from), from)).toContain('if (!open || !fits) return')
    const draw = source.slice(from, to)
    expect(draw).toContain('new Map(Object.values(CARRIERS).map((c) => [c.id, dark ? darkCarrier(c.color) : c.color]))')
    expect(draw).toContain("dot.setAttribute('fill', fill.get(t.carrier)")
    expect(source).toContain("const dark = useStore((s) => s.theme) === 'dark'")
    for (const carrier of Object.values(CARRIERS)) {
      expect(darkCarrier(carrier.color), carrier.name).toBe((dotStyle(carrier.color) as Record<string, string>)['--dot-dark'])
      expect(contrast(darkCarrier(carrier.color), DARK_SURFACES['--color-card']), carrier.name).toBeGreaterThanOrEqual(3)
    }
    // Bluepeak's navy as it is sinks into the dark card.
    expect(contrast(CARRIERS.bluepeak.color, DARK_SURFACES['--color-card'])).toBeLessThan(1.5)
  })
})
