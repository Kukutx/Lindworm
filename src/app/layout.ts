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
/** How far the desktop's panels move up without its top bar, into its place (App.tsx). */
export const TOP_BAR = 58

/**
 * The least height the desktop's panels need at a width, in the layout's own px
 * (a window's, divided by its scale), counting only the panels the deployment
 * draws. The camera controls stand 79 px down and fold to 109 px; the
 * operations panel, up to 202 px tall (a timeline that scrolls, with its key),
 * stands 12 px below them; the KPI cards stand 8 px above the hall's banner (InsideBanner: 157 px
 * up, 38 px tall), their foot 146 px down in a row. Without the top bar
 * everything at the top sits `TOP_BAR` higher.
 */
export function desktopRoom(width: number, on: (feature: Feature) => boolean = has) {
  const controls = 79 + 109
  let need = controls + 16
  if (on('operations')) need = Math.max(need, controls + 12 + 202 + (width < OPS_ON_TRACKER_BELOW ? 157 : 26))
  if (on('kpi')) need = Math.max(need, (width < KPI_COLUMN_BELOW ? 300 : 146) + 8 + 38 + 157)
  return need - (on('topbar') ? 0 : TOP_BAR)
}

/** The phone layout's choice as a media query, for following rotation and resizing. */
export function phoneQuery(on: (feature: Feature) => boolean = has) {
  const short = (room: number) => `(max-height: ${room - 0.02}px)`
  const parts = [`(max-width: ${PHONE_BELOW - 0.02}px)`, `(pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px)`]
  // The room needed changes only at these widths, and only ever falls as the window widens.
  for (const edge of [KPI_COLUMN_BELOW, OPS_ON_TRACKER_BELOW]) {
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

/**
 * Interface zoom for a window: the desktop layout is never scaled below its design size, nor so far up that
 * its panels lose the height they need (a wide, short window), and the phone layout not at all.
 */
export const uiScale = (width: number, touch = touchScreen(), height = Infinity, on: (feature: Feature) => boolean = has) =>
  isPhoneLayout(width, touch, height, on) ? 1 : Math.max(1, Math.min(1.5, width / 1440, height / desktopRoom(width, on)))

/** On a phone: the top bar and the KPI strip (its foot at 118 px), with a gap, in px. */
export const PHONE_TOP = 128
/** On a short screen with the sheet open: the top bar alone, the KPI strip having made way. */
export const PHONE_TOP_SHORT = 64
/** On a phone: the sheet's height when open, as a share of the screen. */
export const PHONE_SHEET = 0.56
/** On a phone: the camera controls' height and their gap above the open sheet, in px. */
const PHONE_CONTROLS = 146 + 10

/**
 * Below this height an open sheet leaves no room for the camera controls under
 * the KPI strip (its foot and a 6 px gap): the strip makes way for the map.
 */
export const STRIP_BELOW = Math.ceil((118 + 6 + PHONE_CONTROLS) / (1 - PHONE_SHEET))
/** Below this height there is no room for them under the top bar either (its foot at 56 px, and 6): they make way too. */
export const CONTROLS_BELOW = Math.ceil((56 + 6 + PHONE_CONTROLS) / (1 - PHONE_SHEET))
export const STRIP_QUERY = `(max-height: ${STRIP_BELOW - 0.02}px)`
export const CONTROLS_QUERY = `(max-height: ${CONTROLS_BELOW - 0.02}px)`
/** On a phone: how much of the sheet shows while it is collapsed, in px. */
export const PHONE_PEEK = 88

/**
 * How far above the middle of a phone's screen a selection should sit, in px,
 * to be in the middle of the strip between the top panels and the open sheet.
 */
export const phoneLift = (height: number) => {
  const top = height < STRIP_BELOW ? PHONE_TOP_SHORT : PHONE_TOP
  return Math.max(0, height / 2 - (top + height * (1 - PHONE_SHEET)) / 2)
}
