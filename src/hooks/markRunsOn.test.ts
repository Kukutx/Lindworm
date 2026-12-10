import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRunsOn } from './markRunsOn'

// A scroller 300 px tall with `pad` px of bottom padding, holding rows `tall` px tall from 13 px down.
function card(tall: number, pad: number) {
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
  vi.stubGlobal('getComputedStyle', () => ({ paddingBottom: `${pad}px` }))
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
    const c = card(600, 10)
    c.measured()
    expect(c.more()).toBe(true)
    // The end: rows end at 613, the padding under them at 623 = 323 + 300.
    c.scrollTo(323)
    expect(c.more()).toBe(false)
    c.scrollTo(320)
    expect(c.more()).toBe(true)
  })

  it('counts the padding the action row covers on the desktop card, none in the sheet', () => {
    // Rows end 4 px above the visible foot: with 10 px of padding below them, the row is still pinned.
    const desk = card(283, 10)
    desk.measured()
    expect(desk.more()).toBe(true)
    desk.unmark()
    const sheet = card(283, 0)
    sheet.measured()
    expect(sheet.more()).toBe(false)
  })

  it('lets go of the card, its mark and its listeners when the card goes', () => {
    const c = card(600, 10)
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
