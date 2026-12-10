/**
 * The two layouts. The phone layout, with its bottom sheet, is for windows
 * narrower than `PHONE_BELOW` px (a phone, half of a laptop's screen, where the
 * desktop's panels would cover the map), for touch screens narrower than
 * `TOUCH_BELOW` (a tablet held upright, a phone on its side) and for windows
 * shorter than `SHORT_BELOW` (a phone on its side, a small embed); everything else
 * shows the interface designed at 1440 px, never scaled down (wider windows
 * scale it up), its panels restacking through container queries. The root
 * element carries `data-layout="phone"` or `"desktop"`, and panels style the
 * phone layout with the `phone:` variant (index.css).
 */
export const PHONE_BELOW = 760
export const TOUCH_BELOW = 1024
export const SHORT_BELOW = 500
/** The same choice as a media query, for following rotation and resizing. */
export const PHONE_QUERY = `(max-width: ${PHONE_BELOW - 0.02}px), (pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px), (max-height: ${SHORT_BELOW - 0.02}px)`
/** A screen too short for the KPI strip and the camera controls beside the open sheet: they make way for the map. */
export const SHORT_QUERY = `(max-height: ${SHORT_BELOW - 0.02}px)`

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
export const isPhoneLayout = (width: number, touch = touchScreen(), height = Infinity) => width < PHONE_BELOW || (touch && width < TOUCH_BELOW) || height < SHORT_BELOW

/**
 * Whether the page is in the phone layout now. Read from the media query its
 * styles follow, so the camera and the panels never disagree (`innerWidth` is
 * rounded, and on some phones follows a pinch); the width rule where there is none.
 */
export const inPhoneLayout = () => mediaQuery(PHONE_QUERY)?.matches ?? isPhoneLayout(window.innerWidth, touchScreen(), window.innerHeight)

/** Interface zoom for a window: the desktop layout is never scaled below its design size, and the phone layout not at all. */
export const uiScale = (width: number, touch = touchScreen(), height = Infinity) => (isPhoneLayout(width, touch, height) ? 1 : Math.max(1, Math.min(1.5, width / 1440)))

/** On a phone: the top bar and the KPI strip, in px. */
export const PHONE_TOP = 128
/** On a short screen with the sheet open: the top bar alone, the KPI strip having made way. */
export const PHONE_TOP_SHORT = 64
/** On a phone: the sheet's height when open, as a share of the screen. */
export const PHONE_SHEET = 0.56
/** On a phone: how much of the sheet shows while it is collapsed, in px. */
export const PHONE_PEEK = 88

/**
 * How far above the middle of a phone's screen a selection should sit, in px,
 * to be in the middle of the strip between the top panels and the open sheet.
 */
export const phoneLift = (height: number) => {
  const top = height < SHORT_BELOW ? PHONE_TOP_SHORT : PHONE_TOP
  return Math.max(0, height / 2 - (top + height * (1 - PHONE_SHEET)) / 2)
}
