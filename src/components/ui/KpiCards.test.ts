import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fmtChange } from '../../domains/warehouse/sim/view'
import { Change } from './KpiCards'

const draw = (by: number, text: string, better?: 'more' | 'less') => renderToStaticMarkup(createElement(Change, { by, text, since: 9 * 60 + 40, better }))

describe('KPI change', () => {
  it('is not drawn at all when nothing changed', () => {
    expect(draw(0, fmtChange(0))).toBe('')
  })

  it('where up is good, points up in the good tone and down in the bad tone, and says since when', () => {
    const rise = draw(0.4, fmtChange(0.4, 1, true), 'more')
    expect(rise).toContain('+0.4%')
    expect(rise).toContain('lucide-arrow-up')
    expect(rise).toContain('text-ok-ink')
    expect(rise).toContain('Change since 09:40')

    const fall = draw(-0.4, fmtChange(-0.4, 1, true), 'more')
    expect(fall).toContain('−0.4%')
    expect(fall).toContain('lucide-arrow-down')
    expect(fall).toContain('text-bad-ink')
    expect(fall).not.toContain('text-ok-ink')
  })

  it('colours a rise as bad where less is better', () => {
    expect(draw(2, '+2', 'less')).toContain('text-bad-ink')
    expect(draw(-2, '−2', 'less')).toContain('text-ok-ink')
  })

  it('leaves stock and trucks neutral: they go up and down in a normal day', () => {
    for (const [by, arrow] of [[12, 'lucide-arrow-up'], [-1, 'lucide-arrow-down']] as const) {
      const change = draw(by, fmtChange(by))
      expect(change).toContain(arrow)
      expect(change).toContain('text-ink-2')
      expect(change).not.toContain('text-ok-ink')
      expect(change).not.toContain('text-bad-ink')
    }
  })
})

describe('KPI labels', () => {
  it('names the docked trucks so, and keeps a label to one line on a phone narrow card', async () => {
    vi.resetModules()
    await import('../../testing/warehouse')
    const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
    const { KpiCards } = await import('./KpiCards')
    primeWorld()
    const html = renderToStaticMarkup(createElement(KpiCards))
    expect(html).toContain('>Docked trucks<')
    expect(html).toMatch(/\d+ inbound · WH-\d+/)
    // "On-time delivery" is 88 px at 11 px (measured on a 312 px phone at 125 % text): a card narrower than
    // that says "On time" instead of taking two lines, so the strip keeps its height.
    expect(html).toContain('<span class="@max-[90px]:hidden">On-time delivery</span><span class="hidden @max-[90px]:inline">On time</span>')
    expect(html).toMatch(/class="card pointer-events-auto @container /)
  })
})
