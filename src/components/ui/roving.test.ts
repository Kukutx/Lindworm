import type { KeyboardEvent } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { moveFocus, nextIndex, tabKeys } from './roving'

describe('nextIndex', () => {
  it('goes down a column and round, and up from the top to the bottom', () => {
    expect(nextIndex('ArrowDown', 0, 3)).toBe(1)
    expect(nextIndex('ArrowDown', 2, 3)).toBe(0)
    expect(nextIndex('ArrowUp', 0, 3)).toBe(2)
    expect(nextIndex('ArrowUp', 2, 3)).toBe(1)
  })

  it('from none of them, down is the first and up the last', () => {
    expect(nextIndex('ArrowDown', -1, 3)).toBe(0)
    expect(nextIndex('ArrowUp', -1, 3)).toBe(2)
  })

  it('a row takes left and right, and leaves up and down alone', () => {
    expect(nextIndex('ArrowRight', 1, 3, true)).toBe(2)
    expect(nextIndex('ArrowLeft', 0, 3, true)).toBe(2)
    expect(nextIndex('ArrowDown', 0, 3, true)).toBeNull()
    expect(nextIndex('ArrowRight', 0, 3)).toBeNull()
  })

  it('Home and End go to the ends; other keys and no items, nowhere', () => {
    expect(nextIndex('Home', 2, 3)).toBe(0)
    expect(nextIndex('End', 0, 3)).toBe(2)
    expect(nextIndex('Enter', 0, 3)).toBeNull()
    expect(nextIndex('ArrowDown', -1, 0)).toBeNull()
  })
})

describe('moveFocus and tabKeys', () => {
  afterEach(() => vi.unstubAllGlobals())

  const items = (selected = -1) => ['a', 'b', 'c'].map((name, i) => ({ name, focus: vi.fn(), click: vi.fn(), getAttribute: (attr: string) => (attr === 'aria-selected' ? String(i === selected) : null) }))
  const press = (key: string, list: ReturnType<typeof items>, extra: object = {}) => {
    const e = { key, currentTarget: { querySelectorAll: () => list }, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...extra }
    return e as unknown as KeyboardEvent<HTMLElement> & { preventDefault: () => void; stopPropagation: () => void }
  }

  it('focuses the next item and keeps the key from the camera', () => {
    const list = items()
    vi.stubGlobal('document', { activeElement: list[0] })
    const e = press('ArrowDown', list)
    expect(moveFocus(e, 'button')).toBe(list[1])
    expect(list[1].focus).toHaveBeenCalled()
    expect(e.preventDefault).toHaveBeenCalled()
    expect(e.stopPropagation).toHaveBeenCalled()
  })

  it('leaves other keys, and arrows with a modifier, to the page', () => {
    const list = items()
    vi.stubGlobal('document', { activeElement: list[0] })
    for (const e of [press('Tab', list), press('ArrowDown', list, { altKey: true }), press('ArrowDown', list, { ctrlKey: true }), press('End', list, { metaKey: true })]) {
      expect(moveFocus(e, 'button')).toBeNull()
      expect(e.preventDefault).not.toHaveBeenCalled()
      expect(e.stopPropagation).not.toHaveBeenCalled()
    }
    expect(list.some((x) => x.focus.mock.calls.length)).toBe(false)
  })

  it('a tab strip shows the tab the arrow moves to', () => {
    const list = items()
    vi.stubGlobal('document', { activeElement: list[2] })
    tabKeys(press('ArrowRight', list))
    expect(list[0].focus).toHaveBeenCalled()
    expect(list[0].click).toHaveBeenCalled()
    tabKeys(press('ArrowDown', list))
    expect(list.filter((x) => x.click.mock.calls.length)).toHaveLength(1)
  })

  it('keeps up and down on a tab strip from the camera, and leaves them to the page with a modifier', () => {
    const list = items(0)
    vi.stubGlobal('document', { activeElement: list[0] })
    for (const key of ['ArrowUp', 'ArrowDown']) {
      const e = press(key, list)
      tabKeys(e)
      expect(e.preventDefault).toHaveBeenCalled()
      expect(e.stopPropagation).toHaveBeenCalled()
      const held = press(key, list, { altKey: true })
      tabKeys(held)
      expect(held.stopPropagation).not.toHaveBeenCalled()
    }
    // Neither moves to another tab.
    expect(list.some((x) => x.focus.mock.calls.length || x.click.mock.calls.length)).toBe(false)
    // Other keys, Tab and Enter among them, go on as before.
    for (const key of ['Tab', 'Enter', 'q']) {
      const e = press(key, list)
      tabKeys(e)
      expect(e.preventDefault).not.toHaveBeenCalled()
      expect(e.stopPropagation).not.toHaveBeenCalled()
    }
  })

  it('on the tab already shown, a key only moves the focus there', () => {
    const list = items(0)
    vi.stubGlobal('document', { activeElement: list[2] })
    tabKeys(press('Home', list))
    expect(list[0].focus).toHaveBeenCalled()
    expect(list[0].click).not.toHaveBeenCalled()
  })
})
