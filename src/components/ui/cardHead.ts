import { cx } from './cx'

// A card's head (`data-card-head`) is pinned at the top while a short card scrolls, so its name and buttons stay in
// reach. Opaque, as the action row at the foot is, and covering the scroller's top padding too, so no row shows above
// it (under its buttons, whose focus ring shows whole over that cover). Not on a window under 500 px tall (a phone on its side), where the sheet is so short that a pinned head would
// leave a row or two to read. There the head, the status line and the action row are a little tighter too, so the
// row under the status line (a truck's or a forklift's meter) shows whole above the action row.
// The desktop card does the same by the room it has (DetailPanel.tsx): tighter where its rows would not all show
// (`data-short`). Where that room is a phone sheet's (`data-low`) its head, pinned all the same, takes one line once
// the rows are scrolled (`data-tucked`, cardFit.ts): the name and the buttons. The picture goes, the lines above and
// under the name are still read out. What it gives up goes above what follows it, so the rows do not move (as a margin
// of the head itself, Chrome took it off the scroll's reach).
export const HEAD =
  'sticky top-0 z-[2] flex items-start gap-[10px] border-b border-line bg-(--pop) pb-[11px] before:absolute before:inset-x-0 before:bottom-full before:-z-1 before:h-[14px] before:bg-(--pop) [@media(max-height:499.98px)]:static [@media(max-height:499.98px)]:pb-[8px] [@media(max-height:499.98px)]:before:hidden group-data-[short]/card:pb-[8px] group-data-[tucked]/card:items-center group-data-[tucked]/card:[&+*]:mt-(--head-tuck)'
/** What a tucked head leaves out: its picture, and, still read out, the lines above and under its name. */
export const TUCKED_OFF = 'group-data-[tucked]/card:hidden'
export const TUCKED_UNSEEN = 'group-data-[tucked]/card:sr-only'
export const EYEBROW = `truncate text-[9.5px] font-bold tracking-[0.07em] text-brand-ink uppercase phone:text-[10.5px] ${TUCKED_UNSEEN}`
export const TITLE = 'mt-[4px] truncate text-[15px] font-bold tracking-[-0.01em] text-ink group-data-[tucked]/card:mt-0'
// Two lines where one is too short, as with larger text on a phone: a driver and plate are read whole.
export const SUB = `tnum mt-[4px] line-clamp-2 text-[11px] leading-[1.3] text-mute phone:text-[11.5px] ${TUCKED_UNSEEN}`

/** A button of a card's foot. */
export const actionClass = (primary?: boolean) =>
  cx(
    'flex h-[27px] shrink-0 items-center gap-[6px] rounded-[8px] px-[11px] text-[11.5px] font-semibold transition-colors disabled:cursor-default disabled:opacity-60 phone:h-[44px] phone:rounded-[11px] phone:px-[14px] phone:text-[12.5px] touch:hit-area',
    primary ? 'bg-brand text-white hover:bg-brand-600' : 'border border-line-2 bg-card text-ink hover:bg-tile',
  )
