/**
 * The two layouts. The phone layout, with its bottom sheet, is for windows
 * narrower than `PHONE_BELOW` px (a phone, half of a laptop's screen, where the
 * desktop's panels would cover the map), for touch screens narrower than
 * `TOUCH_BELOW` (a tablet held upright, a phone on its side) and for windows
 * shorter than `SHORT_BELOW` (a small embed, a window over docked developer
 * tools), whose height the desktop's panels do not fit; everything else
 * shows the interface designed at 1440 px, never scaled down (wider windows
 * scale it up), its panels restacking through container queries. The root
 * element carries `data-layout="phone"` or `"desktop"`, and panels style the
 * phone layout with the `phone:` variant (index.css).
 */
export const PHONE_BELOW = 760
export const TOUCH_BELOW = 1024
/** Below this width the desktop's KPI cards stand in a column (KpiCards), its foot 300 px down. */
export const KPI_COLUMN_BELOW = 1120
/**
 * A desktop window shorter than this has no room for its panels. Below 1360 px wide the operations
 * panel stands on the tracker (OpsPanel: 157 px up), up to 181 px tall (the network's lists), and the
 * camera controls above it need 109 px from 79 px down, with a 12 px gap; below `KPI_COLUMN_BELOW`
 * the KPI column (to 300 px) meets the hall's banner (InsideBanner: 157 px up, 38 px tall), with 8.
 * The larger of the two, at any width.
 */
export const SHORT_BELOW = Math.max(79 + 109 + 12 + 181 + 157, 300 + 8 + 38 + 157)
/** The same choice as a media query, for following rotation and resizing. */
export const PHONE_QUERY = `(max-width: ${PHONE_BELOW - 0.02}px), (pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px), (max-height: ${SHORT_BELOW - 0.02}px)`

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
export const isPhoneLayout = (width: number, touch = touchScreen(), height = Infinity) =>
  width < PHONE_BELOW || (touch && width < TOUCH_BELOW) || height < SHORT_BELOW

/**
 * Whether the page is in the phone layout now. Read from the media query its
 * styles follow, so the camera and the panels never disagree (`innerWidth` is
 * rounded, and on some phones follows a pinch); the width rule where there is none.
 */
export const inPhoneLayout = () => mediaQuery(PHONE_QUERY)?.matches ?? (typeof window !== 'undefined' && isPhoneLayout(window.innerWidth, touchScreen(), window.innerHeight))

/** Interface zoom for a window: the desktop layout is never scaled below its design size, and the phone layout not at all. */
export const uiScale = (width: number, touch = touchScreen(), height = Infinity) => (isPhoneLayout(width, touch, height) ? 1 : Math.max(1, Math.min(1.5, width / 1440)))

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
 * Below `SHORT_BELOW` the controls make way too.
 */
export const STRIP_BELOW = Math.ceil((118 + 6 + PHONE_CONTROLS) / (1 - PHONE_SHEET))
export const STRIP_QUERY = `(max-height: ${STRIP_BELOW - 0.02}px)`
export const SHORT_QUERY = `(max-height: ${SHORT_BELOW - 0.02}px)`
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
