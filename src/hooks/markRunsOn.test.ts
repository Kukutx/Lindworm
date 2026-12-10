import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRunsOn } from './markRunsOn'

// A scroller 300 px tall holding rows `tall` px tall from 13 px down. An action row's negative margin
// takes the scroller's bottom padding back, so with one the rows' foot is the scroller's end; without,
// the empty padding follows the rows.
function card(tall: number) {
  const marks = new Set<string>()
  const listeners: (() => void)[] = []
  const scroller = {
    scrollTop: 0,
    clientHeight: 300,
    toggleAttribute: (name: string, on: boolean) => void (on ? marks.add(name) : marks.delete(name)),
    removeAttribute: (name: string) => void marks.delete(name),
    addEventListener: (_: string, fn: () => void) => void listeners.push(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.splice(listeners.indexOf(fn), 1),
  }
  const rows = { offsetTop: 13, offsetHeight: tall, parentElement: scroller }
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
