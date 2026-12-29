import { describe, expect, it } from 'vitest'
import { PULL, SLOP, SWIPE, dragTo, followSelection, pullStarts, pulledClosed, rest, swipeEnd, swipeMove, swipeStart, swipeTo, tapTab, travelOf } from './sheet'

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

describe('a drag on the sheet, by one finger', () => {
  const press = (pointerId: number, clientY: number, clientX = 100, isPrimary = true) => ({ pointerId, clientX, clientY, isPrimary })

  it('starts for the primary finger only, and not while another drag is under way', () => {
    const s = swipeStart(null, press(1, 500), false, 300)
    expect(s).not.toBeNull()
    expect(swipeStart(s, press(2, 400), false, 300)).toBeNull()
    expect(swipeStart(null, press(3, 400, 100, false), false, 300)).toBeNull()
  })

  it("follows only the finger that began it, once it moves past the slop and up or down", () => {
    const s = swipeStart(null, press(1, 500), false, 300)!
    // A second finger pinching the map moves a long way: the sheet stays.
    expect(swipeMove(s, press(2, 100))).toBeNull()
    expect(swipeMove(s, press(1, 500 - (SLOP - 1)))).toBeNull()
    // Mostly sideways: the tab strip's own scroll.
    expect(swipeMove(s, press(1, 490, 160))).toBeNull()
    expect(swipeMove(s, press(1, 400))).toBe(200)
    expect(s.dragging).toBe(true)
  })

  it('ends on the lift of its own finger, resting where the store has the sheet now when the drag was short', () => {
    const s = swipeStart(null, press(1, 500), false, 300)!
    swipeMove(s, press(1, 480))
    expect(swipeEnd(s, press(2, 100), false)).toBeNull()
    // A pick opened the sheet meanwhile; a short drag leaves it open, as the store has it.
    expect(swipeEnd(s, press(1, 490), true)).toEqual({ settle: true, set: null, swallow: true })
    // Far enough up: open, asked of the store.
    expect(swipeEnd(s, press(1, 500 - SWIPE), false)).toEqual({ settle: true, set: true, swallow: true })
    // A tap that never moved: nothing settles, and the click is a tap.
    const tap = swipeStart(null, press(1, 500), false, 300)!
    expect(swipeEnd(tap, press(1, 502), false)).toEqual({ settle: null, set: null, swallow: false })
  })

  it('collapses to its peek at the foot, and on its side to a middle height under the camera controls, never below its peek', () => {
    expect(rest(true)).toBe('translateY(0)')
    expect(rest(true, true)).toBe('translateY(0)')
    expect(rest(false)).toBe('translateY(calc(100% - 88px))')
    expect(rest(false, true)).toBe('translateY(min(156px, calc(100% - 88px)))')
    // A drag follows the finger over the same way: down to the peek at the foot, or to the middle height on its side,
    // as far as a short sheet still keeps its peek.
    expect(travelOf(400, false)).toBe(400 - 88)
    expect(travelOf(326, true)).toBe(156)
    expect(travelOf(200, true)).toBe(200 - 88)
  })
})

describe('a finger on the content of the open sheet', () => {
  it('pulls the sheet once it has gone down further than sideways, and otherwise leaves it to scroll', () => {
    expect(pullStarts(5, 2)).toBeNull()
    expect(pullStarts(12, 3)).toBe(true)
    expect(pullStarts(-12, 3)).toBe(false)
    expect(pullStarts(10, 14)).toBe(false)
  })
})
