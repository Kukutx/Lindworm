import { deskSizes } from '../../app/layout'

/**
 * The room, in px, below which the desktop card's head takes one line, its name and buttons, once its rows are
 * scrolled (`data-low`, `tuckHead`): pinned whole, it would leave a row or two to read. Pinned all the same, the card
 * stays named and closable.
 */
export const LOW_CARD = 260

/**
 * The room, in px, a tightened card must have to spare before it is laid out as it is again: a window resized a
 * little or a row of the card's own coming and going does not switch its spacing back and forth. The panel under it
 * is taken at its tallest (`steadyRoom`), so its tabs and rows do not count.
 */
export const LOOSEN_ROOM = 24

/**
 * How the desktop card is laid out in the room it has (`steadyRoom`). Tighter (`short`, read by the cards' parts in
 * details.tsx as `group-data-[short]/card:`) when it would not show whole as it is: decided on its height without the
 * tightening (`natural`), so that the tightening cannot undo itself. A card that is tighter (`tight`) stays so until
 * it has `LOOSEN_ROOM` to spare. Its head may take one line (`low`) on the room alone.
 */
export function cardFit(room: number, natural: number, tight = false) {
  return { short: natural + (tight ? LOOSEN_ROOM : 0) > room, low: room < LOW_CARD }
}

/** The operations panel under the card: as it stands now, and how tall it can be (`DESK_SIZES.ops`). */
export type OpsUnder = { panel: Pick<HTMLElement, 'offsetTop' | 'offsetHeight'>; tallest: number }

type Box = Pick<HTMLElement, 'clientHeight' | 'offsetTop' | 'offsetHeight' | 'hasAttribute' | 'removeAttribute' | 'toggleAttribute'> & {
  parentElement: Pick<HTMLElement, 'clientHeight'> | null
}

/**
 * The room `box` leaves its card with the operations panel under it (`ops`) at its tallest: what the box has now,
 * less what the panel, 12 px clear of it as now (useRoomAbove), would take beyond what is under the box now. The
 * same on each of the panel's tabs and however many rows it lists.
 */
export function steadyRoom(box: Box, ops?: OpsUnder) {
  const layout = box.parentElement
  if (!ops || !layout) return box.clientHeight
  const under = layout.clientHeight - box.offsetTop - box.offsetHeight
  const most = layout.clientHeight - ops.panel.offsetTop - ops.panel.offsetHeight + ops.tallest + 12
  return box.clientHeight - Math.max(0, most - under)
}

/**
 * The operations panel beside the card's box in the layout (`data-panel="ops"`), where the deployment draws one. It
 * must stay a direct child of the layout's element, as the box is (App.tsx): it is looked for there alone.
 */
export function opsUnder(box: Pick<HTMLElement, 'parentElement'>): OpsUnder | undefined {
  const panel = box.parentElement?.querySelector<HTMLElement>(':scope > [data-panel="ops"]')
  return panel ? { panel, tallest: deskSizes().ops } : undefined
}

/**
 * Marks `box` as `cardFit` decides for the card it shows (`card`, the scroller), read before it is drawn: the
 * tightening is taken off for the reading, so the card's natural height is what is measured. A card just shown
 * (`fresh`) is decided anew, whatever the card before it was.
 */
export function fitCard(box: Box, card: Pick<HTMLElement, 'scrollHeight'>, fresh = false, ops?: OpsUnder) {
  const tight = box.hasAttribute('data-short')
  if (tight) box.removeAttribute('data-short')
  const { short, low } = cardFit(steadyRoom(box, ops), card.scrollHeight, tight && !fresh)
  box.toggleAttribute('data-short', short)
  box.toggleAttribute('data-low', low)
}

/**
 * How far, in px, the rows of a desktop card whose room is low are scrolled before its head takes one line, its name
 * and buttons (`data-tucked`); and how near the top they come back before it is whole again.
 */
export const TUCK_AFTER = 12
export const UNTUCK_AT = 4

type TuckBox = Pick<HTMLElement, 'hasAttribute' | 'setAttribute' | 'removeAttribute'> & { style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'> }
type TuckCard = Pick<HTMLElement, 'scrollTop' | 'querySelector'>

/** Takes the tucking off `box`: its head whole, nothing kept for it above what follows. */
function untuck(box: TuckBox) {
  box.removeAttribute('data-tucked')
  box.style.removeProperty('--head-tuck')
}

/**
 * Where the card's room is low (`data-low`) and its head is pinned (not on a window under 500 px tall, where it
 * scrolls away with the rows, details.tsx), the head takes one line once its rows are scrolled and is whole again
 * back at the top. The rows do not move as it does: what it gives up goes above what follows it (`--head-tuck`),
 * measured as it tucks and, `again`, as the card is fitted anew.
 */
export function tuckHead(box: TuckBox, card: TuckCard, again = false) {
  const head = card.querySelector<HTMLElement>('[data-card-head]')
  const was = box.hasAttribute('data-tucked')
  const tucked =
    head !== null && box.hasAttribute('data-low') && card.scrollTop > (was ? UNTUCK_AT : TUCK_AFTER) && getComputedStyle(head).position === 'sticky'
  if (tucked === was && !(tucked && again)) return
  untuck(box)
  if (!head || !tucked) return
  // Unrounded, so the rows do not move by a fraction of a px.
  const whole = head.getBoundingClientRect().height
  // Measured with room to spare: with the rows any shorter for a moment, the scroll would be pulled back to their end.
  box.style.setProperty('--head-tuck', `${whole}px`)
  box.setAttribute('data-tucked', '')
  box.style.setProperty('--head-tuck', `${whole - head.getBoundingClientRect().height}px`)
}

/**
 * Fits `card`, just shown in `box`, now and again as the box or the card's rows (its first child) change size, and
 * tucks its head as its rows scroll (`tuckHead`); returns the way to stop.
 */
export function watchCard(
  box: Box & TuckBox & Pick<HTMLElement, 'parentElement'>,
  card: Pick<HTMLElement, 'scrollHeight' | 'firstElementChild' | 'addEventListener' | 'removeEventListener'> & TuckCard,
) {
  const fit = (fresh = false) => {
    // A card just shown is measured with its own head whole, not as the card before it left the box.
    if (fresh) untuck(box)
    fitCard(box, card, fresh, opsUnder(box))
    tuckHead(box, card, true)
  }
  const scrolled = () => tuckHead(box, card)
  fit(true)
  card.addEventListener('scroll', scrolled, { passive: true })
  if (typeof ResizeObserver === 'undefined') return () => card.removeEventListener('scroll', scrolled)
  const watch = new ResizeObserver(() => fit())
  watch.observe(box as unknown as Element)
  if (card.firstElementChild) watch.observe(card.firstElementChild)
  return () => {
    watch.disconnect()
    card.removeEventListener('scroll', scrolled)
  }
}
