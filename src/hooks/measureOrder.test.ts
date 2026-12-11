import { act, reconciler } from '@react-three/fiber'
import { createElement, useLayoutEffect, useMemo, useRef, type ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useDrawnSize, useHeight } from './useHeight'
import { useMarkLayout } from './usePhone'

// Effects run as in the page, without a DOM: components that draw nothing, through React's own reconciler (the one
// the 3D scene draws with), against stand-ins for the elements they measure.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
function mount() {
  const root = reconciler.createContainer({} as Parameters<typeof reconciler.createContainer>[0], 0, null, false, null, '', () => {}, () => {}, () => {}, () => {})
  return (element: ReactElement) => act(async () => void reconciler.updateContainer(element, root, null, () => {}))
}

describe('what panels measure as they are drawn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is measured with the styles of the layout it is drawn in: the layout is marked before any layout effect runs', async () => {
    const root = { dataset: {} as Record<string, string | undefined> }
    vi.stubGlobal('document', { documentElement: root })
    // A panel that measures itself as the layout changes, as the hall's banner does, inside the page that marks it.
    const seen: string[] = []
    const Panel = ({ phone }: { phone: boolean }) => {
      useLayoutEffect(() => void seen.push(`${phone ? 'phone' : 'desktop'} drawn, ${root.dataset.layout}${root.dataset.sheet ? ` ${root.dataset.sheet}` : ''} marked`), [phone])
      return null
    }
    const Page = ({ phone, side }: { phone: boolean; side: boolean }) => {
      useMarkLayout(phone, side)
      return createElement(Panel, { phone })
    }
    const draw = mount()
    await draw(createElement(Page, { phone: true, side: false }))
    await draw(createElement(Page, { phone: false, side: false }))
    await draw(createElement(Page, { phone: true, side: true }))
    expect(seen).toEqual(['phone drawn, phone marked', 'desktop drawn, desktop marked', 'phone drawn, phone side marked'])
  })

  it("reports the desktop's camera controls only once their room is measured, with the tools that fit there", async () => {
    // DeskControls: every tool until the room under the KPI cards is measured, then those that fit there.
    const reports: [number, number, boolean][] = []
    const report = (w: number, h: number, fresh: boolean) => void reports.push([w, h, fresh])
    const Controls = ({ hall }: { hall: string }) => {
      const place = useRef({ clientHeight: 240 })
      const room = useHeight(place)
      const card = useMemo(() => ({ current: { offsetWidth: 37, offsetHeight: room === Infinity ? 420 : 228 } }), [room])
      useDrawnSize(card, room !== Infinity, hall, report)
      return null
    }
    const draw = mount()
    await draw(createElement(Controls, { hall: 'WH-01' }))
    expect(reports).toEqual([[37, 228, true]])
    // Drawn again in the same hall: nothing new; in another: at once again.
    await draw(createElement(Controls, { hall: 'WH-01' }))
    await draw(createElement(Controls, { hall: 'WH-02' }))
    expect(reports).toEqual([
      [37, 228, true],
      [37, 228, true],
    ])
  })
})
