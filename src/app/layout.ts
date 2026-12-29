import { useSyncExternalStore } from 'react'
import { has, type Feature } from './config'

/**
 * The two layouts. The phone layout, with its bottom sheet, is for windows
 * narrower than `PHONE_BELOW` px (a phone, half of a laptop's screen, where the
 * desktop's panels would cover the map), for touch screens narrower than
 * `TOUCH_BELOW` (a tablet held upright, a phone on its side) and for windows
 * too short for the desktop's panels (`desktopRoom`: a small embed, a window
 * over docked developer tools); everything else shows the interface designed
 * at 1440 px, never scaled down (wider windows scale it up, as far as their
 * height leaves its panels room), its panels restacking through container
 * queries. The root element carries `data-layout="phone"` or `"desktop"`, and
 * panels style the phone layout with the `phone:` variant (index.css).
 */
export const PHONE_BELOW = 760
export const TOUCH_BELOW = 1024
/** Below this width the desktop's KPI cards stand in a column (KpiCards), its foot 300 px down. */
export const KPI_COLUMN_BELOW = 1120
/** Below this width the operations panel stands on the tracker (OpsPanel: 157 px up), not at the foot (26 px up). */
export const OPS_ON_TRACKER_BELOW = 1360
/**
 * Below this width the shipment tracker (31 px in, 860 px wide, 12 px clear) reaches under the right-hand
 * column, which starts 410 px from the edge (ShipmentTracker).
 */
export const TRACKER_UNDER_BELOW = 31 + 860 + 12 + 410
/** How far the desktop's panels move up without its top bar, into its place (App.tsx). */
export const TOP_BAR = 58

/**
 * The desktop's panels that grow on a touch screen (the `touch:` styles, index.css), in the layout's own px,
 * with a mouse and with a finger: the camera controls folded to zoom in, zoom out and the More tools button
 * (a 31 or 44 px button each, a rule and padding: CameraControls, toolbar.ts), the operations panel at its
 * tallest (a list that scrolls, under 24 or 40 px tabs, and the timeline's key: OpsPanel), and the hall's
 * banner (InsideBanner).
 */
export const DESK_SIZES = {
  mouse: { column: 109, ops: 202, banner: 38 },
  touch: { column: 148, ops: 266, banner: 52 },
} as const

/**
 * The desktop's right-hand column, in px of the layout, as DetailPanel and CameraControls place it: the card `edge`
 * in from the right and `card` wide, the camera controls `gap` left of it (at the edge where no card is drawn), both
 * `top` down; each as tall as it is drawn, down to 12 px above the operations panel or the tracker under it.
 */
export const DESK_RIGHT = { top: 79, edge: 26, card: 337, gap: 10 } as const

/** The desktop's panel sizes for a pointer: a finger's where `touch`. */
export const deskSizes = (touch = touchScreen()) => DESK_SIZES[touch ? 'touch' : 'mouse']

/**
 * The least height the desktop's panels need at a width, in the layout's own px
 * (a window's, divided by its scale), counting only the panels the deployment
 * draws, at their sizes for the pointer (`touch`: a finger's, `DESK_SIZES`). On
 * the right the camera controls, 79 px down and folding to their least, stand
 * 12 px above what is under them: the operations panel at its tallest, and the
 * tracker (26 px up, 121 px tall) where it reaches under them. On the left what
 * stands at the foot, the hall's banner (157 px up) or the tracker, stays 8 px
 * below the KPI cards (their foot 300 px down in a column, 146 px in a row) or
 * the top bar (64 px). Without the top bar everything at the top sits `TOP_BAR`
 * higher.
 */
export function desktopRoom(width: number, on: (feature: Feature) => boolean = has, touch = false) {
  const size = DESK_SIZES[touch ? 'touch' : 'mouse']
  const tracker = on('tracker') ? 26 + 121 : 0
  const right = Math.max(on('operations') ? (width < OPS_ON_TRACKER_BELOW ? 157 : 26) + size.ops : 0, width < TRACKER_UNDER_BELOW ? tracker : 0)
  const left = Math.max(on('interior') ? 157 + size.banner : 0, tracker)
  const above = on('kpi') ? (width < KPI_COLUMN_BELOW ? 300 : 146) : 64
  const need = Math.max(79 + size.column + (right ? 12 + right : 16), left ? above + 8 + left : 0)
  return need - (on('topbar') ? 0 : TOP_BAR)
}

/**
 * The phone layout's choice as a media query, for following rotation, resizing and a change of pointer (a
 * 2-in-1 turned into a tablet): a touch screen needs more height for the desktop's larger controls.
 */
export function phoneQuery(on: (feature: Feature) => boolean = has) {
  const short = (room: number) => `(max-height: ${room - 0.02}px)`
  const parts = [`(max-width: ${PHONE_BELOW - 0.02}px)`, `(pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px)`]
  // The room needed changes only at these widths, and only ever falls as the window widens. A finger needs
  // at least what a mouse does, so its parts only add to the mouse's.
  for (const touch of [false, true]) {
    const pointer = touch ? '(pointer: coarse) and ' : ''
    const room = (width: number) => desktopRoom(width, on, touch)
    const more = (width: number) => !touch || room(width) > desktopRoom(width, on)
    for (const edge of [KPI_COLUMN_BELOW, TRACKER_UNDER_BELOW, OPS_ON_TRACKER_BELOW]) {
      if (room(edge - 1) > room(edge) && more(edge - 1)) parts.push(`${pointer}(max-width: ${edge - 0.02}px) and ${short(room(edge - 1))}`)
    }
    if (more(Infinity)) parts.push(pointer + short(room(Infinity)))
  }
  return parts.join(', ')
}

let lists: { from: typeof matchMedia; byText: Map<string, MediaQueryList> } | null = null

/** A media query's live list, made once; null without `matchMedia` (a server, most tests). */
export function mediaQuery(text: string): MediaQueryList | null {
  if (typeof matchMedia !== 'function') return null
  if (lists?.from !== matchMedia) lists = { from: matchMedia, byText: new Map() }
  let list = lists.byText.get(text)
  if (!list) lists.byText.set(text, (list = matchMedia(text)))
  return list
}

/** Whether the main pointer is a finger. */
export const touchScreen = () => mediaQuery('(pointer: coarse)')?.matches ?? false

/** Calls `changed` whenever a media query's answer changes; returns the way to stop. */
const follow = (text: string) => (changed: () => void) => {
  const list = mediaQuery(text)
  list?.addEventListener('change', changed)
  return () => list?.removeEventListener('change', changed)
}

/** Calls `changed` when the main pointer changes between a finger and a mouse (a 2-in-1 turned into a tablet); returns the way to stop. */
export const followPointer = follow('(pointer: coarse)')

/**
 * `touchScreen()` as React state: a component sized for the pointer (the desktop's camera controls, whose
 * buttons are a finger's 44 px on a touch screen) draws again when it changes, as on a 2-in-1 turned into a
 * tablet, where its styles change with it.
 */
export const useTouchScreen = () => useSyncExternalStore(followPointer, touchScreen, touchScreen)

/** Whether any pointer is a mouse or a trackpad, which suggests a keyboard too. */
export const finePointer = () => mediaQuery('(any-pointer: fine)')?.matches ?? false

const followFinePointer = follow('(any-pointer: fine)')

/** `finePointer()` as React state, following a 2-in-1 whose keyboard and trackpad come off or go back on. */
export const useFinePointer = () => useSyncExternalStore(followFinePointer, finePointer, finePointer)

/** Whether a window this wide, and this tall, gets the phone layout. */
export const isPhoneLayout = (width: number, touch = touchScreen(), height = Infinity, on: (feature: Feature) => boolean = has) =>
  width < PHONE_BELOW || (touch && width < TOUCH_BELOW) || height < desktopRoom(width, on, touch)

/**
 * Whether the page is in the phone layout now. Read from the media query its
 * styles follow, so the camera and the panels never disagree (`innerWidth` is
 * rounded, and on some phones follows a pinch); the width rule where there is none.
 */
export const inPhoneLayout = () => mediaQuery(phoneQuery())?.matches ?? (typeof window !== 'undefined' && isPhoneLayout(window.innerWidth, touchScreen(), window.innerHeight))

const isSlider = (el: Element | null) => el?.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range'
/** Whether keys pressed go into what has focus: a text field or editable text, which on a phone brings up its keyboard. */
export const takesText = (el: Element | null) => !!el && ((el.tagName === 'INPUT' && !isSlider(el)) || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)

/** Whether a key belongs to what has the focus rather than to the view: any key to a field, the arrows to a slider. */
export const keepsKey = (el: Element | null, key: string) => takesText(el) || (isSlider(el) && /^(Arrow|Page|Home$|End$)/.test(key))

/**
 * Below this many px either way a window has no room to frame a view for (an embed hidden, collapsed to
 * nothing, or squeezed to a line): what is worked out from its size would land far off the map.
 */
export const LEAST_ROOM = 50

/** Whether the window has no room to frame for (see `LEAST_ROOM`). */
export const noRoom = (width = window.innerWidth, height = window.innerHeight) => !(width >= LEAST_ROOM && height >= LEAST_ROOM)

/**
 * Follows a window's size from `start` (width and height, in px), saying what each settled change asks of
 * the view: to be framed again, as any resize is, and always when the view `waits` for room and now has it;
 * nothing, for a phone's keyboard that resizes the page (an Android app's web view,
 * `interactive-widget=resizes-content`) coming up over a field being typed in, so the view the reader set
 * stays; and to settle (keep what is in view, with the hold the panels now ask for) as it goes down again,
 * typed in still or not (a tap on the map closes it).
 */
export function resizeFollower(start: readonly [number, number]) {
  let last = start
  // The page's height before a keyboard came up over it, while it is up.
  let raised: number | null = null
  return (now: readonly [number, number], typing: boolean, phone = inPhoneLayout(), waits = false): 'reframe' | 'settle' | 'none' => {
    const [from, to] = [last, now]
    last = now
    // A view that waits for room is framed as soon as there is room, whatever the window did meanwhile.
    if (waits && !noRoom(to[0], to[1])) return 'reframe'
    if (from[0] === to[0] && from[1] === to[1]) return 'none'
    if (from[0] !== to[0] || !phone) {
      raised = null
      return 'reframe'
    }
    if (to[1] < from[1] && typing) {
      raised ??= from[1]
      return 'none'
    }
    if (to[1] > from[1] && (raised !== null || typing)) {
      if (raised === null || to[1] >= raised) raised = null
      return 'settle'
    }
    return 'reframe'
  }
}

/**
 * Interface zoom for a window: the desktop layout is never scaled below its design size, nor so far up that
 * its panels lose the height they need (a wide, short window), and the phone layout not at all.
 */
export const uiScale = (width: number, touch = touchScreen(), height = Infinity, on: (feature: Feature) => boolean = has) =>
  isPhoneLayout(width, touch, height, on) ? 1 : Math.max(1, Math.min(1.5, width / 1440, height / desktopRoom(width, on, touch)))

/** On a phone: the top bar and the KPI strip (its foot at 118 px with its labels on one line), with a gap, in px. */
export const PHONE_TOP = 128
/** On a phone: the top bar's foot, in px. */
const BAR_FOOT = 56
/** On a short screen with the sheet open: the top bar alone, the KPI strip having made way. */
export const PHONE_TOP_SHORT = BAR_FOOT + 8
/** On a phone: the sheet's height when open, as a share of the screen. */
export const PHONE_SHEET = 0.56
/** How much taller than the window the panels' layer is, and how far up it starts: the top bar's room, where it is not drawn (App.tsx). */
const lifted = (on: (feature: Feature) => boolean = has) => (on('topbar') ? 0 : TOP_BAR)
/**
 * On a phone: the open sheet's height as CSS, with `plus` px over it, for what stands on the sheet: its share of
 * the screen, taken of the panels' layer less the room it has over the window.
 */
export const phoneSheetCss = (plus = 0, on: (feature: Feature) => boolean = has) => `calc(${PHONE_SHEET} * (100% - ${lifted(on)}px) + ${plus}px)`
/** On a phone: the camera controls' card, in px: three 44 px buttons and a rule, 146 long and 48 across, 8 from the edge (CameraControls, toolbar.ts). */
export const PHONE_CONTROLS_CARD = { long: 146, across: 48, edge: 8 }
/** On a phone: the camera controls' height and their gap above the open sheet, in px. */
const PHONE_CONTROLS = PHONE_CONTROLS_CARD.long + 10
/** On a phone: the width the camera controls take at the right edge (48 px, 8 from the edge). */
export const PHONE_CONTROLS_WIDE = PHONE_CONTROLS_CARD.across + PHONE_CONTROLS_CARD.edge

/**
 * On a phone: the KPI strip's foot, in px. 118 with its labels on one line; the page measures it
 * (`measureStrip`), since they wrap on a narrow screen or in a longer language.
 */
let stripFoot = PHONE_TOP - 10
const stripBelow = (foot: number) => Math.ceil((foot + 6 + PHONE_CONTROLS) / (1 - PHONE_SHEET))
const below = (height: number) => `(max-height: ${height - 0.02}px)`

/**
 * Below this height an open sheet leaves no room for the camera controls under
 * the KPI strip (its foot and a 6 px gap): the strip makes way for the map.
 * It follows the strip's measured foot, and so does its query.
 */
export let STRIP_BELOW = stripBelow(stripFoot)
/** Below this height there is no room for them under the top bar either (its foot, and 6): they make way too. */
export const CONTROLS_BELOW = Math.ceil((BAR_FOOT + 6 + PHONE_CONTROLS) / (1 - PHONE_SHEET))
export let STRIP_QUERY = below(STRIP_BELOW)
export const CONTROLS_QUERY = below(CONTROLS_BELOW)
/** On a phone: how much of the sheet shows while it is collapsed, in px. */
export const PHONE_PEEK = 88

/* ---- The side sheet ---- */

/**
 * A phone layout wider than it is tall and at least this wide (a phone on its side, a wide short window) holds the
 * sheet at the right, beside the map, as map apps hold theirs on a phone on its side: there a bottom sheet would leave
 * the map a strip between the KPI strip and the sheet, and show a row or two of what it holds. On the right, where the
 * desktop's card and the camera controls stand, with the KPI strip and the hall's banner on the left as there.
 */
export const SIDE_FROM = 600
/**
 * The side sheet: `share` of the screen wide, `least` to `most` px, `edge` px in from the right, from the top bar's
 * foot (and 8 px) down to the screen's foot; what stands beside it keeps `gap` px from it.
 */
export const SIDE_SHEET = { share: 0.44, least: 300, most: 400, edge: 8, gap: 10 } as const
/** The side sheet's width, in px, on a screen `w` px wide. */
export const sideWidth = (w: number) => Math.min(SIDE_SHEET.most, Math.max(SIDE_SHEET.least, SIDE_SHEET.share * w))
/** The side sheet's width as CSS, of the panels' layer (as wide as the screen in the phone layout). */
export const SIDE_WIDTH_CSS = `clamp(${SIDE_SHEET.least}px, ${SIDE_SHEET.share * 100}%, ${SIDE_SHEET.most}px)`
/** CSS for how far from the right edge what stands beside the side sheet ends: its width, its edge and the gap. */
export const besideSideCss = (plus = 0) => `calc(${SIDE_WIDTH_CSS} + ${SIDE_SHEET.edge + SIDE_SHEET.gap + plus}px)`
/** The side sheet's choice within the phone layout, as a media query, for following rotation and resizing. */
export const SIDE_QUERY = `(orientation: landscape) and (min-width: ${SIDE_FROM}px)`
/** Whether a phone layout this wide and tall holds its sheet at the side: as `SIDE_QUERY` says, a square counting as upright. */
export const isSideSheet = (width: number, height: number) => width > height && width >= SIDE_FROM
/** Whether the page holds its sheet at the side now: the phone layout, on its side (`SIDE_QUERY`). */
export const inSideSheet = () =>
  inPhoneLayout() && (mediaQuery(SIDE_QUERY)?.matches ?? (typeof window !== 'undefined' && isSideSheet(window.innerWidth, window.innerHeight)))
/** With the side sheet: the right edge of the room it leaves the map, in px: its own left edge, less the gap. */
export const sideRoomRight = (w: number) => w - SIDE_SHEET.edge - sideWidth(w) - SIDE_SHEET.gap
/** With the side sheet: how far the KPI strip ends from the right edge, in px, past the camera controls' lane where they are drawn. */
export const sideStripRight = (on: (feature: Feature) => boolean = has) => (on('controls') ? PHONE_CONTROLS_CARD.across + 8 : 0)

/** With the side sheet: where it and what stands beside it at the top start, in px down the screen: 8 under the top bar, or 6 without it (its room is the panels'). */
export const sideTop = (on: (feature: Feature) => boolean = has) => PHONE_TOP_SHORT - lifted(on)

/**
 * With the side sheet collapsed: how far below its open top it rests, in px, the head of what it holds in view (as a
 * map's sheet does on its side), under the camera controls standing over it at the outer edge, and a 10 px gap.
 */
export const SIDE_REST = PHONE_CONTROLS_CARD.long + 10
/**
 * With the side sheet collapsed: whether the camera controls stand over it at the screen's outer edge, where `room`
 * px from their top to the screen's foot leave it at least its least peek under them; else beside it, as when open.
 */
export const controlsOuter = (room: number) => room - PHONE_PEEK >= SIDE_REST

/**
 * With the side sheet: where the camera controls stand, in px from the top left, as PhoneControls places them, level
 * with the KPI strip (8 px under the top bar): in a column beside the sheet while it is `open`, or where there is no
 * room over it; collapsed, over it at the outer edge, where the thumb is; null where the screen is too short for the
 * column above the banner's place, or they are not drawn. Framing keeps the room they take beside it, open or not.
 */
export function sideControls(w: number, h: number, on: (feature: Feature) => boolean = has, open = true) {
  const top = sideTop(on)
  if (!on('controls') || h - 8 - top < PHONE_CONTROLS_CARD.long) return null
  const right = open || !controlsOuter(h - top) ? sideRoomRight(w) : w - PHONE_CONTROLS_CARD.edge
  return { left: right - PHONE_CONTROLS_CARD.across, right, top, bottom: top + PHONE_CONTROLS_CARD.long }
}

/**
 * With the side sheet: how far above the middle of the screen a selection should sit, in px (below it where
 * negative), to be in the middle of the room left of the sheet, under what stands at the top; with `above`, how far
 * its name pill rises, lower where that room is short, so the pill clears the top panels, though never so low that it
 * leaves the screen.
 */
export const sideLift = (height: number, above = 0) => {
  const top = phoneTop()
  const middle = height / 2 - (top + height) / 2
  if (!above) return middle
  return Math.min(middle, Math.max(height / 2 - top - above, height / 2 - (height - 12)))
}

/** Takes the KPI strip's foot as the page measured it, in px; says whether it moved. */
export function measureStrip(foot: number) {
  if (!(foot > 0) || Math.abs(foot - stripFoot) < 0.5) return false
  stripFoot = foot
  STRIP_BELOW = stripBelow(foot)
  STRIP_QUERY = below(STRIP_BELOW)
  return true
}

/** Whether the KPI strip stands at the top of a phone: drawn, and not made way for the open sheet (`height`). */
const stripShown = (height: number, on: (feature: Feature) => boolean) => on('kpi') && !(height < STRIP_BELOW)

/**
 * On a phone: the foot of what stands at the top, in px: the KPI strip as measured, or the top bar where the strip
 * makes way or is not drawn; with neither, the top of the screen.
 */
export const phoneTopFoot = (height = Infinity, on: (feature: Feature) => boolean = has) =>
  stripShown(height, on) ? stripFoot : on('topbar') ? BAR_FOOT : 0

/** On a phone: where the strip between the top panels and the sheet starts, in px: 10 under the KPI strip, else 8 down. */
export const phoneTop = (height = Infinity, on: (feature: Feature) => boolean = has) => phoneTopFoot(height, on) + (stripShown(height, on) ? 10 : 8)

/**
 * On a phone, where the camera controls stand, in px from the top left, as PhoneControls places them: at the
 * right edge, 10 px above the sheet, `open` or collapsed; in a column where the strip between what stands at
 * the top (the KPI strip, or the top bar where it makes way) and them has room for one, else in a row. Null
 * where they make way beside the open sheet, have no room even for a row, or are not drawn. With the side sheet
 * (`side`, as the page holds it), as `sideControls` places them.
 */
export function phoneControls(width: number, height: number, open: boolean, on: (feature: Feature) => boolean = has, side = inSideSheet()) {
  if (side) return sideControls(width, height, on, open)
  if (!on('controls') || (open && height < CONTROLS_BELOW)) return null
  const foot = (open ? height * (1 - PHONE_SHEET) : height - PHONE_PEEK) - 10
  // PhoneControls measures from the strip's designed foot, not the measured one, in the panels' layer, which
  // starts the top bar's room higher where it is not drawn.
  const room = foot - (on('kpi') && !(open && height < STRIP_BELOW) ? PHONE_TOP : PHONE_TOP_SHORT) + lifted(on)
  const right = width - PHONE_CONTROLS_CARD.edge
  if (room >= PHONE_CONTROLS_CARD.long) return { left: right - PHONE_CONTROLS_CARD.across, right, top: foot - PHONE_CONTROLS_CARD.long, bottom: foot }
  if (room >= PHONE_CONTROLS_CARD.across) return { left: right - PHONE_CONTROLS_CARD.long, right, top: foot - PHONE_CONTROLS_CARD.across, bottom: foot }
  return null
}

/**
 * How far above the middle of a phone's screen a selection should sit, in px,
 * to be in the middle of the strip between the top panels and the open sheet.
 * With `above`, how far its name pill rises above where it stands, in px, it
 * sits lower where the strip is short, so that the pill clears the top panels,
 * though never so low that the sheet covers it.
 */
export const phoneLift = (height: number, above = 0) => {
  const top = phoneTop(height)
  const middle = Math.max(0, height / 2 - (top + height * (1 - PHONE_SHEET)) / 2)
  if (!above) return middle
  const clear = height / 2 - top - above
  const least = height / 2 - (height * (1 - PHONE_SHEET) - 12)
  return Math.min(middle, Math.max(clear, least))
}
