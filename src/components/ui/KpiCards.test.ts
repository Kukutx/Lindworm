import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fmtChange } from '../../sim/view'
import { Change } from './KpiCards'

const draw = (by: number, text: string) => renderToStaticMarkup(createElement(Change, { by, text, since: 9 * 60 + 40 }))

describe('KPI change', () => {
  it('is not drawn at all when nothing changed', () => {
    expect(draw(0, fmtChange(0))).toBe('')
  })

  it('points up in the good tone for a rise and down in the bad tone for a fall, and says since when', () => {
    const rise = draw(12, fmtChange(12))
    expect(rise).toContain('+12')
    expect(rise).toContain('lucide-arrow-up')
    expect(rise).toContain('text-ok-ink')
    expect(rise).toContain('Change since 09:40')

    const fall = draw(-0.4, fmtChange(-0.4, 1, '%'))
    expect(fall).toContain('−0.4%')
    expect(fall).toContain('lucide-arrow-down')
    expect(fall).toContain('text-bad-ink')
    expect(fall).not.toContain('text-ok-ink')
  })
})
