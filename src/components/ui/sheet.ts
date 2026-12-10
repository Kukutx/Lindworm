/** The phone's bottom sheet: open or collapsed, and how it was before the current selection. */
export interface SheetState {
  open: boolean
  /** Whether it was open before something was selected; null while nothing is. */
  back: boolean | null
}

/**
 * A selection opens the sheet on its details; clearing it puts the sheet back
 * the way it was, so a truck picked from the open list returns to the list,
 * and one tapped in the scene leaves the scene clear again. Collapsed by hand
 * meanwhile, it stays collapsed.
 */
export function followSelection(state: SheetState, selected: boolean): SheetState {
  // A pick that finds the sheet collapsed by hand goes back to it collapsed.
  if (selected) return { open: true, back: state.open ? (state.back ?? true) : false }
  if (state.back === null) return state
  // Back to the list it came from, unless the reader collapsed the sheet to look at the scene.
  return { open: state.open && state.back, back: null }
}

/** Shorter than this (px) a drag on the sheet's head is a tap, not a swipe. */
export const SWIPE = 24

/** Moved less than this (px), a press on the sheet is still a tap, and the sheet stays where it is. */
export const SLOP = 8

/**
 * Where the sheet stands, in px below its open place, while a drag of `dy` px
 * that began with it `open` (or collapsed, `travel` px lower) is under way: it
 * follows the finger, and goes no higher than open nor lower than collapsed.
 */
export const dragTo = (open: boolean, dy: number, travel: number) => Math.min(travel, Math.max(0, (open ? 0 : travel) + dy))

/** What a vertical drag of `dy` px on the sheet's head asks for: open (up), collapsed (down), or nothing. */
export function swipeTo(dy: number): boolean | null {
  if (Math.abs(dy) < SWIPE) return null
  return dy < 0
}

/**
 * Further than this (px), a drag down on the open sheet's content that began
 * with it scrolled to the top collapses the sheet: there is nothing above to
 * scroll to. Mostly sideways (`dx`), it was a swipe along something else.
 */
export const PULL = 48

export const pulledClosed = (dy: number, dx = 0) => dy > PULL && dy > Math.abs(dx)

/** A tab of the sheet tapped: another one switches to it and opens; the current one opens or collapses. */
export function tapTab(open: boolean, current: boolean): boolean {
  return current ? !open : true
}
