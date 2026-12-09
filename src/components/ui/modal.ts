const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface KeyLike {
  key: string
  shiftKey: boolean
  preventDefault(): void
  stopPropagation(): void
}

/**
 * The keyboard while a modal card is open, heard before anything else: Esc
 * and `?` close it, Tab and Shift+Tab go round its own controls and never
 * leave it, and no key reaches the shortcuts or the search box behind it.
 */
export function modalKey(e: KeyLike, root: ParentNode | null, active: Element | null, close: () => void) {
  e.stopPropagation()
  if (e.key === 'Escape' || e.key === '?') {
    e.preventDefault()
    close()
  } else if (e.key === 'Tab') {
    e.preventDefault()
    const items = root ? [...root.querySelectorAll<HTMLElement>(FOCUSABLE)] : []
    if (!items.length) return
    const at = items.indexOf(active as HTMLElement)
    const step = e.shiftKey ? items.length - 1 : 1
    items[at < 0 ? (e.shiftKey ? items.length - 1 : 0) : (at + step) % items.length].focus()
  }
}
