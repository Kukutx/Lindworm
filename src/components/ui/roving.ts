import type { KeyboardEvent } from 'react'

/**
 * Where an arrow key, Home or End moves the focus among `n` items from item
 * `i` (-1: none of them): along a row when `across`, else down a column,
 * round from one end to the other. Null for any other key.
 */
export function nextIndex(key: string, i: number, n: number, across = false): number | null {
  if (n === 0) return null
  switch (key) {
    case across ? 'ArrowRight' : 'ArrowDown':
      return (i + 1) % n
    case across ? 'ArrowLeft' : 'ArrowUp':
      return i <= 0 ? n - 1 : i - 1
    case 'Home':
      return 0
    case 'End':
      return n - 1
    default:
      return null
  }
}

/**
 * Moves the focus to the next of the `selector` items inside the element that
 * has this key handler; the key then does nothing else (the camera's arrow keys
 * included). Returns the item moved to, or null when the key was not one of these.
 */
export function moveFocus(e: KeyboardEvent<HTMLElement>, selector: string, across = false): HTMLElement | null {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)]
  const next = nextIndex(e.key, items.indexOf(document.activeElement as HTMLElement), items.length, across)
  if (next === null || e.altKey || e.ctrlKey || e.metaKey) return null
  e.preventDefault()
  e.stopPropagation()
  items[next].focus()
  return items[next]
}

/**
 * A tab strip's keys: the arrows, Home and End move to a tab and show it, as a
 * click would; on the tab already shown they only move the focus there (a click
 * on it may mean more, such as folding a sheet). Up and down do nothing on the
 * row: while it has the focus every arrow is its own, so none pans the camera
 * behind it (with the focus in the scene or on the page they still do). Put it
 * on the element with role="tablist"; give the shown tab `tabIndex={0}` and the
 * others -1, so Tab passes the strip in one step.
 */
export function tabKeys(e: KeyboardEvent<HTMLElement>) {
  const tab = moveFocus(e, '[role="tab"]', true)
  if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click()
  if (!tab && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    e.stopPropagation()
  }
}

/** Esc in a search field takes two steps, as search boxes have it: the first clears what was typed, the next leaves. */
export const escapeStep = (q: string): 'clear' | 'leave' => (q ? 'clear' : 'leave')
