import { describe, expect, it, vi } from 'vitest'
import { modalKey } from './modal'

const press = (key: string, shiftKey = false) => ({ key, shiftKey, preventDefault: vi.fn(), stopPropagation: vi.fn() })

// A card with three controls; only what the selector asks for.
function card(count: number) {
  const items = Array.from({ length: count }, (_, i) => ({ name: `control ${i}`, focus: vi.fn() }))
  return { items, root: { querySelectorAll: () => items } as unknown as ParentNode }
}

describe('modal card keyboard', () => {
  it('keeps Tab and Shift+Tab going round the card’s own controls', () => {
    const { items, root } = card(3)
    const close = vi.fn()
    const tab = press('Tab')
    modalKey(tab, root, items[2] as unknown as Element, close)
    expect(tab.preventDefault).toHaveBeenCalled()
    expect(items[0].focus).toHaveBeenCalled()

    modalKey(press('Tab', true), root, items[0] as unknown as Element, close)
    expect(items[2].focus).toHaveBeenCalled()

    // Focus that has wandered outside comes back to the first (or, going back, the last) control.
    modalKey(press('Tab'), root, null, close)
    expect(items[0].focus).toHaveBeenCalledTimes(2)
    modalKey(press('Tab', true), root, null, close)
    expect(items[2].focus).toHaveBeenCalledTimes(2)
    expect(close).not.toHaveBeenCalled()
  })

  it('closes on Esc and ?, and lets no key through to the shortcuts or the search box behind it', () => {
    const { items, root } = card(1)
    for (const key of ['Escape', '?']) {
      const close = vi.fn()
      const e = press(key)
      modalKey(e, root, items[0] as unknown as Element, close)
      expect(close).toHaveBeenCalledOnce()
      expect(e.stopPropagation).toHaveBeenCalled()
    }
    for (const key of ['m', '0', '/', ' ', 'ArrowLeft', 'Tab']) {
      const close = vi.fn()
      const e = press(key)
      modalKey(e, root, items[0] as unknown as Element, close)
      expect(e.stopPropagation).toHaveBeenCalled()
      expect(close).not.toHaveBeenCalled()
    }
  })
})
