import { describe, expect, it } from 'vitest'
import { otherExamples } from './examples'
import { MODELS } from './model/load'

describe('the other examples', () => {
  it('are offered where nobody has said what the view shows, each by its own address', () => {
    const list = otherExamples({ domain: 'model', model: 'city', live: false }, false, false)
    expect(list.map((e) => e.id).sort()).toEqual(['warehouse', ...Object.keys(MODELS).filter((id) => id !== 'city')].sort())
    const link = (id: string, search: string) => list.find((e) => e.id === id)!.link(search)
    expect(link('warehouse', '?domain=city&select=road:R-01&lang=zh')).toBe('?lang=zh')
    expect(link('factory', '?domain=city&theme=dark')).toBe('?domain=factory&theme=dark')
    expect(otherExamples({ live: false }, false, false).map((e) => e.id)).not.toContain('warehouse')
  })

  it('are not where a deployment, a backend, a host page or a model of its own decides', () => {
    expect(otherExamples({ live: false }, true, false)).toEqual([])
    expect(otherExamples({ live: false }, false, true)).toEqual([])
    expect(otherExamples({ live: true }, false, false)).toEqual([])
    expect(otherExamples({ domain: 'model', model: './plant.json', live: false }, false, false)).toEqual([])
  })
})
