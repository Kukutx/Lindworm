import { act, reconciler } from '@react-three/fiber'
import { createElement, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore'
import { useReframeOnLayout } from './usePhone'

// Effects run as in the page, without a DOM, through React's own reconciler (the one the 3D scene draws with).
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
function mount() {
  const root = reconciler.createContainer({} as Parameters<typeof reconciler.createContainer>[0], 0, null, false, null, '', () => {}, () => {}, () => {}, () => {})
  return (element: ReactElement) => act(async () => void reconciler.updateContainer(element, root, null, () => {}))
}

describe('a change of layout', () => {
  it('frames the view again at once, where the sheet moves to the side or back as where the phone layout comes or goes, and not otherwise', async () => {
    const reframe = vi.fn()
    useStore.setState({ reframe })
    const Page = ({ phone, side }: { phone: boolean; side: boolean }) => {
      useReframeOnLayout(phone, side)
      return null
    }
    const draw = mount()
    // Opened upright: the view is framed as it opens, not again.
    await draw(createElement(Page, { phone: true, side: false }))
    await draw(createElement(Page, { phone: true, side: false }))
    expect(reframe).toHaveBeenCalledTimes(0)
    // Turned on its side, and back: at once each time, before a resize settles.
    await draw(createElement(Page, { phone: true, side: true }))
    expect(reframe).toHaveBeenCalledTimes(1)
    await draw(createElement(Page, { phone: true, side: false }))
    expect(reframe).toHaveBeenCalledTimes(2)
    // To the desktop's layout and back.
    await draw(createElement(Page, { phone: false, side: false }))
    await draw(createElement(Page, { phone: true, side: false }))
    expect(reframe).toHaveBeenCalledTimes(4)
  })
})
