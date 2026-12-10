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
})
