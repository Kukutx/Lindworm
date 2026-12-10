import { describe, expect, it } from 'vitest'

// The stylesheet itself, from disk: an import would hand the file to the CSS pipeline, which tests leave out.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const css = fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
const rule = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split('}')[0]

describe('pills over the scene', () => {
  it('stay on a phone screen with a long name: cut with an ellipsis, the code whole', () => {
    // A customer's "Northgate Cross-Dock & Returns Hub East" ran off a 312 px screen.
    expect(rule('.world-pill')).toContain('max-width: 60vw;')
    expect(rule('.world-pill b')).toContain('flex-shrink: 0;')
    // Unless the code alone is wider than the pill: an interior pill's code is a product's name.
    expect(rule('.world-pill b')).toContain('max-width: 100%;')
    const name = rule('.world-pill > span')
    for (const line of ['min-width: 0;', 'overflow: hidden;', 'text-overflow: ellipsis;']) expect(name).toContain(line)
    // On the pill, not on its tail, which hangs below it.
    expect(rule('.world-pill')).not.toContain('overflow')
  })

  it("in a hall, give way with the product's name and keep its units and state whole", () => {
    // "Spring Water 24-pack" kept whole cut "1,200 units · Low Stock" at 390 px, and a long name left it no room.
    expect(rule('.world-pill--name b')).toContain('flex-shrink: 1;')
    expect(rule('.world-pill--name b')).toContain('min-width: 0;')
    expect(rule('.world-pill--name > span')).toContain('flex-shrink: 0;')
    // After the rules it overrides, which have the same weight.
    expect(css.indexOf('\n.world-pill--name b {')).toBeGreaterThan(css.indexOf('\n.world-pill b {'))
    expect(css.indexOf('\n.world-pill--name > span {')).toBeGreaterThan(css.indexOf('\n.world-pill > span {'))
  })
})
