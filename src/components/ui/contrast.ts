import type { CSSProperties } from 'react'

/** Dark text for light fills; the light theme's ink, so it reads the same in either theme. */
export const DARK_TEXT = '#121a30'
export const LIGHT_TEXT = '#ffffff'

const channel = (c: number) => {
  const v = c / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1, 7), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

/** WCAG contrast ratio between two `#rrggbb` colours, from 1 to 21. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** White or dark text, whichever reads better on a fill such as a carrier's colour. */
export const textOn = (fill: string) => (contrast(LIGHT_TEXT, fill) >= contrast(DARK_TEXT, fill) ? LIGHT_TEXT : DARK_TEXT)

/** `#rrggbb` colour `a` laid over `b` at `share` (0 to 1), as an alpha colour or CSS color-mix(in srgb) draws it. */
export function mix(a: string, b: string, share: number) {
  const [x, y] = [a, b].map((h) => Number.parseInt(h.slice(1, 7), 16))
  const c = (shift: number) => Math.round(((x >> shift) & 255) * share + ((y >> shift) & 255) * (1 - share))
  return `#${[16, 8, 0].map((s) => c(s).toString(16).padStart(2, '0')).join('')}`
}

/**
 * The dark theme's colours (index.css) that a carrier's dot is drawn on: the card (a phone's sheet is `--pop`), a
 * list's selected row and the row under the pointer (OpsPanel), and a visit's details (DockTimeline). Constants, as
 * a dot's colour is worked out while either theme is shown; a test holds them to the stylesheet.
 */
export const DARK_SURFACES = { '--color-card': '#1a2236', '--color-brand-50': '#202c52', '--color-hover': '#27314a', '--pop': '#1a2236' } as const
/** The dark theme's text (`--color-ink`), which a dot is lightened toward. */
export const DARK_INK = '#e9edf8'

/**
 * `color` moved toward `toward` only as far as it takes to stand out from each of `surfaces` at `least`:1 (3:1, what
 * WCAG asks of a shape that means something); a colour that already does is left as it is.
 */
export function standOut(color: string, surfaces: readonly string[], toward: string, least = 3) {
  for (let i = 0; i <= 100; i++) {
    const c = mix(toward, color, i / 100)
    if (surfaces.every((s) => contrast(c, s) >= least)) return c
  }
  return toward
}

/**
 * A carrier's dot (the `carrier-dot` class, index.css): its colour, solid, and on the dark theme that colour
 * lightened toward the text only as far as it takes to show on every surface a dot sits on, so it keeps its hue.
 */
export const dotStyle = (color: string) => ({ '--dot': color, '--dot-dark': standOut(color, Object.values(DARK_SURFACES), DARK_INK) }) as CSSProperties
