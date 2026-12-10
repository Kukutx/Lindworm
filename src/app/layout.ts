/**
 * The two layouts. The phone layout, with its bottom sheet, is for windows
 * narrower than `PHONE_BELOW` px (a phone, half of a laptop's screen, where the
 * desktop's panels would cover the map) and for touch screens narrower than
 * `TOUCH_BELOW` (a tablet held upright, a phone on its side); everything else
 * shows the interface designed at 1440 px, never scaled down (wider windows
 * scale it up), its panels restacking through container queries. The root
 * element carries `data-layout="phone"` or `"desktop"`, and panels style the
 * phone layout with the `phone:` variant (index.css).
 */
export const PHONE_BELOW = 760
export const TOUCH_BELOW = 1024
/** The same choice as a media query, for following rotation and resizing. */
export const PHONE_QUERY = `(max-width: ${PHONE_BELOW - 0.02}px), (pointer: coarse) and (max-width: ${TOUCH_BELOW - 0.02}px)`

/** Whether the main pointer is a finger. */
export const touchScreen = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/** Whether a window this wide gets the phone layout. */
export const isPhoneLayout = (width: number, touch = touchScreen()) => width < PHONE_BELOW || (touch && width < TOUCH_BELOW)

/** Interface zoom for a window: the desktop layout is never scaled below its design size, and the phone layout not at all. */
export const uiScale = (width: number, touch = touchScreen()) => (isPhoneLayout(width, touch) ? 1 : Math.max(1, Math.min(1.5, width / 1440)))

/** On a phone: the top bar and the KPI strip, in px. */
export const PHONE_TOP = 128
/** On a phone: the sheet's height when open, as a share of the screen. */
export const PHONE_SHEET = 0.56
/** On a phone: how much of the sheet shows while it is collapsed, in px. */
export const PHONE_PEEK = 88

/**
 * How far above the middle of a phone's screen a selection should sit, in px,
 * to be in the middle of the strip between the top panels and the open sheet.
 */
export const phoneLift = (height: number) => Math.max(0, height / 2 - (PHONE_TOP + height * (1 - PHONE_SHEET)) / 2)
