/**
 * The room, in px, below which the desktop card's head scrolls with its rows (`data-low`), as on a phone on its side:
 * pinned, it would leave a row or two to read.
 */
export const LOW_CARD = 260

/**
 * The room, in px, a tightened card must have to spare before it is laid out as it is again: a tab of the panel under
 * it or a row coming and going does not switch its spacing back and forth.
 */
export const LOOSEN_ROOM = 24

/**
 * How the desktop card is laid out in the room its box leaves it. Tighter (`short`, read by the cards' parts in
 * details.tsx as `group-data-[short]/card:`) when it would not show whole as it is: decided on its height without the
 * tightening (`natural`), so that the tightening cannot undo itself. A card that is tighter (`tight`) stays so until
 * it has `LOOSEN_ROOM` to spare. Its head scrolls with its rows (`low`) on the room alone.
 */
export function cardFit(room: number, natural: number, tight = false) {
  return { short: natural + (tight ? LOOSEN_ROOM : 0) > room, low: room < LOW_CARD }
}

type Box = Pick<HTMLElement, 'clientHeight' | 'hasAttribute' | 'removeAttribute' | 'toggleAttribute'>

/**
 * Marks `box` as `cardFit` decides for the card it shows (`card`, the scroller), read before it is drawn: the
 * tightening is taken off for the reading, so the card's natural height is what is measured. A card just shown
 * (`fresh`) is decided anew, whatever the card before it was.
 */
export function fitCard(box: Box, card: Pick<HTMLElement, 'scrollHeight'>, fresh = false) {
  const tight = box.hasAttribute('data-short')
  if (tight) box.removeAttribute('data-short')
  const { short, low } = cardFit(box.clientHeight, card.scrollHeight, tight && !fresh)
  box.toggleAttribute('data-short', short)
  box.toggleAttribute('data-low', low)
}
