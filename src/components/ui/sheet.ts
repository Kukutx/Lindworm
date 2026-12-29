import { PHONE_PEEK, SIDE_REST } from '../../app/layout'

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

/** A drag on the sheet, kept by the one finger that began it. */
export interface Swipe {
  id: number
  open: boolean
  from: number
  fromX: number
  travel: number
  dragging: boolean
}

type Press = { pointerId: number; isPrimary?: boolean; clientX: number; clientY: number }

/** A press on the sheet starts a drag for the primary finger, and only while no other drag is under way. */
export function swipeStart(under: Swipe | null, e: Press, open: boolean, travel: number): Swipe | null {
  if (under || e.isPrimary === false) return null
  return { id: e.pointerId, open, from: e.clientY, fromX: e.clientX, travel, dragging: false }
}

/**
 * A move of the finger that began the drag: where the sheet stands (px below its open place), once the move is
 * vertical and past the slop; null for another finger, or before that.
 */
export function swipeMove(s: Swipe, e: Press): number | null {
  if (e.pointerId !== s.id) return null
  const dy = e.clientY - s.from
  if (!s.dragging && (Math.abs(dy) < SLOP || Math.abs(dy) < Math.abs(e.clientX - s.fromX))) return null
  s.dragging = true
  return dragTo(s.open, dy, s.travel)
}

/**
 * The finger that began the drag lifted (null for another one): where the sheet comes to rest if it was dragged,
 * given whether the store has it open now (a pick may have opened or closed it meanwhile); what to ask the store
 * for; and whether the click that ends it is swallowed rather than taken for a tap.
 */
export function swipeEnd(s: Swipe, e: Press, openNow: boolean): { settle: boolean | null; set: boolean | null; swallow: boolean } | null {
  if (e.pointerId !== s.id) return null
  const to = swipeTo(e.clientY - s.from)
  return { settle: s.dragging ? (to ?? openNow) : null, set: to, swallow: to !== null || s.dragging }
}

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

/**
 * Whether a finger on the open sheet's content, at the top of what it scrolls, has begun to pull the sheet down (true) or
 * something else (false); null while it has not moved far enough to say.
 */
export const pullStarts = (dy: number, dx: number): boolean | null => (Math.max(Math.abs(dy), Math.abs(dx)) < SLOP ? null : dy > Math.abs(dx))

/** A tab of the sheet tapped: another one switches to it and opens; the current one opens or collapses. */
export function tapTab(open: boolean, current: boolean): boolean {
  return current ? !open : true
}

/**
 * The sheet's transform at rest, open or collapsed to its peek; collapsed on its side (`side`), to a middle height
 * under the camera controls, the head of what it holds in view, though never below its peek.
 */
export const rest = (open: boolean, side = false) =>
  open ? 'translateY(0)' : side ? `translateY(min(${SIDE_REST}px, calc(100% - ${PHONE_PEEK}px)))` : `translateY(calc(100% - ${PHONE_PEEK}px))`

/** How far the sheet travels from open to collapsed, in px, `tall` as it stands, on its side (`side`) or not. */
export const travelOf = (tall: number, side: boolean) => (side ? Math.min(SIDE_REST, tall - PHONE_PEEK) : tall - PHONE_PEEK)
