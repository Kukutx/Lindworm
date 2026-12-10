import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHADE_ROOM, markRunsOn } from './markRunsOn'

// A scroller `shows` px tall (300 unless given), at the top of the window, holding rows `tall` px tall from 13 px
// down. An action row's negative margin takes the scroller's bottom padding back, so with one the rows' foot is the
// scroller's end; without, the empty padding follows the rows. A card may have a head at the top of its rows, which
// scrolls away or is pinned, and an action row (`foot` px tall) pinned at the scroller's foot.
function card(tall: number, { shows = 300, head = 0, pinned = false, foot = 0 } = {}) {
  const marks = new Set<string>()
  const listeners: (() => void)[] = []
  const scroller = {
    scrollTop: 0,
    clientHeight: shows,
    toggleAttribute: (name: string, on: boolean) => void (on ? marks.add(name) : marks.delete(name)),
    removeAttribute: (name: string) => void marks.delete(name),
    addEventListener: (_: string, fn: () => void) => void listeners.push(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.splice(listeners.indexOf(fn), 1),
    getBoundingClientRect: () => ({ top: 0, bottom: shows }),
    querySelector: () => null,
  }
  const parts: Record<string, object | null> = {
    '[data-card-head]': head ? { getBoundingClientRect: () => ({ bottom: 13 + head - (pinned ? 0 : scroller.scrollTop) }) } : null,
    '.card-foot': foot ? { getBoundingClientRect: () => ({ top: shows - foot }) } : null,
  }
  const rows = { offsetTop: 13, offsetHeight: tall, parentElement: scroller, querySelector: (q: string) => parts[q] ?? null }
  let observed: (() => void) | null = null
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(fn: () => void) {
        observed = fn
      }
      observe() {}
      disconnect() {
        observed = null
      }
    },
  )
  const unmark = markRunsOn(rows as unknown as HTMLElement)!
  const scrollTo = (top: number) => {
    scroller.scrollTop = top
    listeners.forEach((fn) => fn())
  }
  return { more: () => marks.has('data-more'), measured: () => observed?.(), scrollTo, unmark, listeners }
}

describe('a card marked while its rows run on under its pinned action row', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is marked while rows lie below what it shows, and not once scrolled to the end', () => {
    const c = card(600)
    c.measured()
    expect(c.more()).toBe(true)
    // The end with an action row: the rows' foot, 613 = 313 + 300.
    c.scrollTo(313)
    expect(c.more()).toBe(false)
    c.scrollTo(310)
    expect(c.more()).toBe(true)
    // Without one, scrolled on into the empty padding under the rows.
    c.scrollTo(323)
    expect(c.more()).toBe(false)
  })

  it('is not marked when it all fits, to the pixel, or when only empty padding lies below', () => {
    // A site card as tall as the panel it opens in: rows from 13 to 300.
    const fits = card(287)
    fits.measured()
    expect(fits.more()).toBe(false)
    fits.unmark()
    const over = card(288)
    over.measured()
    expect(over.more()).toBe(false)
    over.unmark()
    const cut = card(290)
    cut.measured()
    expect(cut.more()).toBe(true)
  })

  it('is not marked while less than a row shows between its head and its action row, as on a phone on its side', () => {
    // 675 x 312: 139 px of sheet, a head to 75 px down and a 56 px action row leave 8 px between them.
    const side = card(400, { shows: 139, head: 62, foot: 56 })
    side.measured()
    expect(side.more()).toBe(false)
    // Scrolled until the head has left a row's room (SHADE_ROOM) above the action row, it is.
    side.scrollTo(SHADE_ROOM - 8 - 1)
    expect(side.more()).toBe(false)
    side.scrollTo(SHADE_ROOM - 8)
    expect(side.more()).toBe(true)
    // A head pinned at the top never leaves the room.
    const pinned = card(400, { shows: 139, head: 62, pinned: true, foot: 56 })
    pinned.measured()
    pinned.scrollTo(100)
    expect(pinned.more()).toBe(false)
    // A desktop card 1280 x 600: 50 px of rows under its head; the shadow stays.
    const short = card(500, { shows: 200, head: 60, pinned: true, foot: 77 })
    short.measured()
    expect(short.more()).toBe(true)
  })

  it('lets go of the card, its mark and its listeners when the card goes', () => {
    const c = card(600)
    c.measured()
    c.unmark()
    expect(c.more()).toBe(false)
    expect(c.listeners).toHaveLength(0)
  })

  it('does nothing for a card not in a scroller', () => {
    expect(markRunsOn(null)).toBeUndefined()
    expect(markRunsOn({ parentElement: null } as unknown as HTMLElement)).toBeUndefined()
  })
})
