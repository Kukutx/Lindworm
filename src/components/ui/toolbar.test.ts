import { describe, expect, it } from 'vitest'
import { TOOL, toolsThatFit } from './toolbar'

// The desktop column: zoom; turn and home; lens and step inside; tour, still and full screen; shortcuts.
const GROUPS = [2, 3, 2, 3, 1]
const ALL = 11
// Eleven buttons, four rules between five groups, fourteen gaps and the padding.
const FULL = TOOL.pad + ALL * TOOL.button + 4 * TOOL.rule + 14 * TOOL.gap

describe('the camera controls on a short window', () => {
  it('shows every tool while they fit', () => {
    expect(FULL).toBe(389)
    expect(toolsThatFit(GROUPS, FULL)).toBe(ALL)
    expect(toolsThatFit(GROUPS, Infinity)).toBe(ALL)
  })

  it('folds the last tools into a menu once they do not', () => {
    // One px short: the menu's button and its rule take the place of the last two, full screen and shortcuts.
    expect(toolsThatFit(GROUPS, FULL - 1)).toBe(ALL - 2)
    // A 1280 x 600 window has about 247 px above the operations panel: zoom, turn and home stay.
    expect(toolsThatFit(GROUPS, 247)).toBe(5)
  })

  it('keeps zoom in and out whatever the room', () => {
    expect(toolsThatFit(GROUPS, 0)).toBe(2)
    expect(toolsThatFit([2], 0)).toBe(2)
    expect(toolsThatFit([1], 0)).toBe(1)
  })

  it('never shows fewer tools in more room', () => {
    let last = 0
    for (let room = 0; room <= 420; room++) {
      const shown = toolsThatFit(GROUPS, room)
      expect(shown).toBeGreaterThanOrEqual(last)
      last = shown
    }
    expect(last).toBe(ALL)
  })
})
