/**
 * The two layouts. Windows at least `PHONE_BELOW` px wide show the interface
 * designed at 1440 px, scaled to the window; narrower ones get the phone
 * layout, unscaled. Panels style the phone with the matching container query,
 * `@max-[600px]:`.
 */
export const PHONE_BELOW = 600
/** The same edge as a media query (just under 600 px, as the container query has it). */
export const PHONE_QUERY = `(max-width: ${PHONE_BELOW - 0.02}px)`

export const isPhoneWidth = (width: number) => width < PHONE_BELOW

/** Interface zoom for a window width: never below a legible floor, and a phone is not zoomed at all. */
export const uiScale = (width: number) => (isPhoneWidth(width) ? 1 : Math.max(0.6, Math.min(1.5, width / 1440)))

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
