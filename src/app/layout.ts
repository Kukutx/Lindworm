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
 * The least height the desktop's panels need at a width, in the layout's own px
 * (a window's, divided by its scale), counting only the panels the deployment
 * draws. On the right the camera controls, 79 px down and folding to 109 px,
 * stand 12 px above what is under them: the operations panel, up to 202 px tall
 * (a timeline that scrolls, with its key), and the tracker (26 px up, 121 px
 * tall) where it reaches under them. On the left what stands at the foot, the
 * hall's banner (157 px up, 38 px tall) or the tracker, stays 8 px below the KPI
 * cards (their foot 300 px down in a column, 146 px in a row) or the top bar
 * (64 px). Without the top bar everything at the top sits `TOP_BAR` higher.
 */
export function desktopRoom(width: number, on: (feature: Feature) => boolean = has) {
  const tracker = on('tracker') ? 26 + 121 : 0
  const right = Math.max(on('operations') ? (width < OPS_ON_TRACKER_BELOW ? 157 : 26) + 202 : 0, width < TRACKER_UNDER_BELOW ? tracker : 0)
  const left = Math.max(on('interior') ? 157 + 38 : 0, tracker)
  const above = on('kpi') ? (width < KPI_COLUMN_BELOW ? 300 : 146) : 64
  const need = Math.max(79 + 109 + (right ? 12 + right : 16), left ? above + 8 + left : 0)
  return need - (on('topbar') ? 0 : TOP_BAR)
}

/** The phone layout's choice as a media query, for following rotation and resizing. */
export function phoneQuery(on: (feature: Feature) => boolean = has) {
  const short = (room: number) => `(max-height: ${room - 0.02}px)`
  const parts = [`(max-width: ${PHONE_BELOW - 0.02}px)`, `(pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px)`]
  // The room needed changes only at these widths, and only ever falls as the window widens.
  for (const edge of [KPI_COLUMN_BELOW, TRACKER_UNDER_BELOW, OPS_ON_TRACKER_BELOW]) {
    const room = desktopRoom(edge - 1, on)
    if (room > desktopRoom(edge, on)) parts.push(`(max-width: ${edge - 0.02}px) and ${short(room)}`)
  }
  return [...parts, short(desktopRoom(Infinity, on))].join(', ')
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

/** Whether a window this wide, and this tall, gets the phone layout. */
export const isPhoneLayout = (width: number, touch = touchScreen(), height = Infinity, on: (feature: Feature) => boolean = has) =>
  width < PHONE_BELOW || (touch && width < TOUCH_BELOW) || height < desktopRoom(width, on)

/**
 * Whether the page is in the phone layout now. Read from the media query its
 * styles follow, so the camera and the panels never disagree (`innerWidth` is
 * rounded, and on some phones follows a pinch); the width rule where there is none.
 */
export const inPhoneLayout = () => mediaQuery(phoneQuery())?.matches ?? (typeof window !== 'undefined' && isPhoneLayout(window.innerWidth, touchScreen(), window.innerHeight))

/** Whether keys pressed go into what has focus: a text field or editable text, which on a phone brings up its keyboard. */
export const takesText = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)

/**
 * Whether a window that changed from `from` to `to` (width and height, in px) is framed again. Not when only
 * its height changed in the phone layout while text is `typing`: a keyboard that resizes the page (an
 * Android app's web view, `interactive-widget=resizes-content`) coming up over a view the reader has set.
 */
export function resizeReframes(from: readonly [number, number], to: readonly [number, number], typing: boolean, phone = inPhoneLayout()) {
  if (from[0] === to[0] && from[1] === to[1]) return false
  return !(phone && typing && from[0] === to[0])
}

/**
 * Interface zoom for a window: the desktop layout is never scaled below its design size, nor so far up that
 * its panels lose the height they need (a wide, short window), and the phone layout not at all.
 */
export const uiScale = (width: number, touch = touchScreen(), height = Infinity, on: (feature: Feature) => boolean = has) =>
  isPhoneLayout(width, touch, height, on) ? 1 : Math.max(1, Math.min(1.5, width / 1440, height / desktopRoom(width, on)))

/** On a phone: the top bar and the KPI strip (its foot at 118 px with its labels on one line), with a gap, in px. */
export const PHONE_TOP = 128
/** On a phone: the top bar's foot, in px. */
const BAR_FOOT = 56
/** On a short screen with the sheet open: the top bar alone, the KPI strip having made way. */
export const PHONE_TOP_SHORT = BAR_FOOT + 8
/** On a phone: the sheet's height when open, as a share of the screen. */
export const PHONE_SHEET = 0.56
/** On a phone: the camera controls' height and their gap above the open sheet, in px. */
const PHONE_CONTROLS = 146 + 10
/** On a phone: the width the camera controls take at the right edge (48 px, 8 from the edge). */
export const PHONE_CONTROLS_WIDE = 48 + 8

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

/** Takes the KPI strip's foot as the page measured it, in px; says whether it moved. */
export function measureStrip(foot: number) {
  if (!(foot > 0) || Math.abs(foot - stripFoot) < 0.5) return false
  stripFoot = foot
  STRIP_BELOW = stripBelow(foot)
  STRIP_QUERY = below(STRIP_BELOW)
  return true
}

/** On a phone: where the strip between the top panels and the sheet starts, in px. */
export const phoneTop = (height = Infinity) => (height < STRIP_BELOW ? PHONE_TOP_SHORT : stripFoot + 10)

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
