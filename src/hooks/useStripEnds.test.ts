import { describe, expect, it } from 'vitest'
import { inView, stripMask, wheelAlong } from './useStripEnds'

// 300 px of a row of 700, as the seven lists of Bologna in the panel of a desktop.
const at = (scrollLeft: number) => ({ scrollLeft, clientWidth: 300, scrollWidth: 700 })

describe('a strip of tabs wider than its place', () => {
  it('fades out only at an end that has more', () => {
    expect(stripMask({ left: false, right: false })).toBeUndefined()
    expect(stripMask({ left: false, right: true })).toBe('linear-gradient(to right, #000, #000 calc(100% - 36px), transparent calc(100% - 0px))')
    expect(stripMask({ left: true, right: false })).toBe('linear-gradient(to right, transparent 0px, #000 36px, #000)')
    // Under an arrow nothing shows.
    expect(stripMask({ left: true, right: false }, 20)).toBe('linear-gradient(to right, transparent 20px, #000 36px, #000)')
  })

  it('moves no further than the tab that shows needs to stand clear of the fades', () => {
    expect(inView(100, 80, at(0))).toBe(0)
    // Cut off at the right, then at the left.
    expect(inView(250, 80, at(0))).toBe(66)
    expect(inView(100, 80, at(200))).toBe(64)
    // The first and the last have no fade beyond them to stand clear of.
    expect(inView(0, 80, at(200))).toBe(0)
    expect(inView(620, 80, at(0))).toBe(400)
    // One wider than the place starts at its beginning.
    expect(inView(200, 400, at(0))).toBe(164)
    // All of it shows: nothing to move.
    expect(inView(200, 80, { scrollLeft: 0, clientWidth: 300, scrollWidth: 300 })).toBe(0)
  })

  it('takes a turn of the wheel until its end, and leaves the rest to the page', () => {
    const down = { deltaX: 0, deltaY: 100, ctrlKey: false }
    expect(wheelAlong(down, at(0))).toBe(100)
    expect(wheelAlong(down, at(400))).toBe(0)
    expect(wheelAlong({ ...down, deltaY: -100 }, at(400))).toBe(-100)
    expect(wheelAlong({ ...down, deltaY: -100 }, at(0))).toBe(0)
    expect(wheelAlong({ ...down, deltaX: 120 }, at(0))).toBe(0)
    expect(wheelAlong({ ...down, ctrlKey: true }, at(0))).toBe(0)
  })
})
