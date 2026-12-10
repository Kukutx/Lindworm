import { describe, expect, it } from 'vitest'
import { PULL, SLOP, SWIPE, dragTo, followSelection, pulledClosed, swipeTo, tapTab } from './sheet'

describe('the phone sheet', () => {
  it('opens on a selection and goes back to how it was once the selection is cleared', () => {
    // Tapped in the scene with the sheet collapsed: the scene is clear again after.
    const fromScene = followSelection({ open: false, back: null }, true)
    expect(fromScene).toEqual({ open: true, back: false })
    expect(followSelection(fromScene, false)).toEqual({ open: false, back: null })

    // Picked from the open list: back to the list.
    const fromList = followSelection({ open: true, back: null }, true)
    expect(fromList).toEqual({ open: true, back: true })
    expect(followSelection(fromList, false)).toEqual({ open: true, back: null })

    // Picked from the list, then collapsed to look at the scene: cleared, it stays collapsed.
    expect(followSelection({ ...fromList, open: false }, false)).toEqual({ open: false, back: null })
    // So it does when something else is picked in the scene before clearing.
    const next = followSelection({ ...fromList, open: false }, true)
    expect(next.open).toBe(true)
    expect(followSelection(next, false).open).toBe(false)
  })

  it('opens again for the next selection, and still goes back to how it was before the first', () => {
    const first = followSelection({ open: false, back: null }, true)
    // Collapsed by hand, then something else is picked.
    const next = followSelection({ ...first, open: false }, true)
    expect(next).toEqual({ open: true, back: false })
    expect(followSelection(next, false).open).toBe(false)
  })

  it('is left alone while nothing is selected', () => {
    expect(followSelection({ open: true, back: null }, false)).toEqual({ open: true, back: null })
    expect(followSelection({ open: false, back: null }, false)).toEqual({ open: false, back: null })
  })

  it('takes a short drag for a tap, and a longer one up or down for open or collapsed', () => {
    expect(swipeTo(0)).toBeNull()
    expect(swipeTo(-(SWIPE - 1))).toBeNull()
    expect(swipeTo(SWIPE - 1)).toBeNull()
    expect(swipeTo(-SWIPE)).toBe(true)
    expect(swipeTo(80)).toBe(false)
  })

  it('follows the finger while dragged, between open and collapsed and no further', () => {
    // 300 px between open and collapsed.
    expect(dragTo(true, 0, 300)).toBe(0)
    expect(dragTo(true, 120, 300)).toBe(120)
    expect(dragTo(false, -120, 300)).toBe(180)
    // Past either end it stops there.
    expect(dragTo(true, -60, 300)).toBe(0)
    expect(dragTo(false, 60, 300)).toBe(300)
    expect(dragTo(true, 900, 300)).toBe(300)
    // A drag starts beyond the slop of a tap, and settles only past the swipe's length.
    expect(SLOP).toBeLessThan(SWIPE)
  })

  it('collapses on a pull down from the top of its content, but not on a nudge or a scroll up', () => {
    expect(pulledClosed(PULL + 1)).toBe(true)
    expect(pulledClosed(PULL)).toBe(false)
    expect(pulledClosed(-200)).toBe(false)
    expect(pulledClosed(PULL + 10, PULL + 20)).toBe(false)
    expect(pulledClosed(PULL + 10, -(PULL + 20))).toBe(false)
    expect(pulledClosed(PULL + 10, PULL)).toBe(true)
  })

  it('opens on another tab, and opens or collapses on the one already showing', () => {
    expect(tapTab(false, false)).toBe(true)
    expect(tapTab(true, false)).toBe(true)
    expect(tapTab(false, true)).toBe(true)
    expect(tapTab(true, true)).toBe(false)
  })
})
