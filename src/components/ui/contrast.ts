import type { CSSProperties } from 'react'
import { CARRIERS } from '../../data/catalog'
import type { CarrierId } from '../../types'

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
/** The dark theme's text (`--color-ink`): how light the grey is that a carrier's colour is lightened toward there (darkBars). */
export const DARK_INK = '#e9edf8'
/**
 * The dark theme's glass (`--glass`): the colour of a card that is not opaque (the desktop's card and operations panel),
 * at this alpha over the scene behind it. Over a white part of the scene it is at its lightest (`DARK_GLASS_LIGHTEST`).
 */
export const DARK_GLASS = { color: '#181f32', alpha: 0.9 } as const
export const DARK_GLASS_LIGHTEST = mix(DARK_GLASS.color, '#ffffff', DARK_GLASS.alpha)

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** A `#rrggbb` colour in OKLab (lightness, a, b), where a colour lightened toward a grey keeps its hue. */
export function oklab(hex: string) {
  const n = Number.parseInt(hex.slice(1, 7), 16)
  const [r, g, b] = [16, 8, 0].map((s) => linear(((n >> s) & 255) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

function fromOklab([L, A, B]: number[]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, gamma(v))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/** How far apart two colours look (CIE76 ΔE): about 2 is just noticed, 10 and more tells them apart at a glance. */
export function difference(x: string, y: string) {
  const lab = (hex: string) => {
    const n = Number.parseInt(hex.slice(1, 7), 16)
    const [r, g, b] = [16, 8, 0].map((s) => linear(((n >> s) & 255) / 255))
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
    const [X, Y, Z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f)
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]
  }
  const [p, q] = [lab(x), lab(y)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/**
 * Every dark surface a carrier's colour is drawn on: a timeline's bar on the operations panel (glass, at its lightest)
 * and a phone's sheet; a dot on those, the card and a list's rows.
 */
const DARK_GROUNDS = [...Object.values(DARK_SURFACES), DARK_GLASS_LIGHTEST]
const barReads = (c: string) => DARK_GROUNDS.every((s) => contrast(c, s) >= 3) && contrast(textOn(c), c) >= 4.5
/** `color` lightened by `share` (0 to 1) toward a grey as light as the dark theme's text, in OKLab: its hue kept. */
const lighten = (color: string, share: number) => {
  const top = oklab(DARK_INK)[0]
  const [L, A, B] = oklab(color)
  return fromOklab([L + (top - L) * share, A * (1 - share), B * (1 - share)])
}
/** How far apart (ΔE) two carriers' bars stay on the dark theme at least, where their colours are as far apart in light. */
const BARS_APART = 12
/**
 * How much lighter (OKLab lightness) the lighter of a light and a dark colour of one hue stays on the dark theme: where
 * it is at least twice that lighter in light.
 */
const BARS_ORDER = 0.05
/** Whether two colours are of one hue (a light and a dark blue): both coloured, at most 20 degrees apart. */
function oneHue(x: string, y: string) {
  const [[, a1, b1], [, a2, b2]] = [oklab(x), oklab(y)]
  if (Math.hypot(a1, b1) < 0.04 || Math.hypot(a2, b2) < 0.04) return false
  const turn = Math.abs(Math.atan2(b1, a1) - Math.atan2(b2, a2))
  return Math.min(turn, 2 * Math.PI - turn) <= Math.PI / 9
}

/**
 * A palette of carrier colours as the dark theme draws them, a dock timeline's bars and the dots alike. Each is
 * lightened, its hue kept, only as far as it takes to stand out from every surface it is drawn on at 3:1 (what WCAG
 * asks of a shape that means something) with the truck's id on a bar in white or dark at 4.5:1 (`textOn`). Two that then look alike, though they do not in light (dark ones that differ in lightness), are told
 * apart again: the lighter one in light is lightened further. So is the lighter of two of one hue (WareTrack's blue
 * and Bluepeak's navy), so they keep their order. A visit that is over washes its colour into the panel as on the
 * light theme (`.timeline-bar--past`). Its limit: a crowd of close colours of one hue (seven or eight blues and more)
 * has too little lightness to share between the panel and the text's grey; its lighter ones may end up identical,
 * grey and out of order.
 */
export function darkBars(palette: readonly string[]) {
  const shares = palette.map((c) => {
    let i = 0
    while (i < 100 && !barReads(lighten(c, i / 100))) i++
    return i
  })
  const bar = (k: number) => lighten(palette[k], shares[k] / 100)
  const order = palette.map((_, k) => k).sort((x, y) => oklab(palette[x])[0] - oklab(palette[y])[0])
  // Each share only grows, to 100 at most, so this ends.
  for (let moved = true; moved; ) {
    moved = false
    order.forEach((lo, x) =>
      order.slice(x + 1).forEach((hi) => {
        const apart = Math.min(BARS_APART, difference(palette[lo], palette[hi]))
        const above = oneHue(palette[lo], palette[hi]) && oklab(palette[hi])[0] - oklab(palette[lo])[0] >= 2 * BARS_ORDER ? BARS_ORDER : -1
        const meets = () => difference(bar(lo), bar(hi)) >= apart && oklab(bar(hi))[0] - oklab(bar(lo))[0] >= above
        if (meets()) return
        // The least lightening that meets both; none where none does: lightened toward grey, colours can come closer.
        const was = shares[hi]
        while (shares[hi] < 100 && !meets()) shares[hi]++
        if (meets()) moved = true
        else shares[hi] = was
      }),
    )
  }
  return palette.map((_, k) => bar(k))
}

/** One carrier's colour as `darkBars` draws it, on its own. */
export const darkBar = (color: string) => darkBars([color])[0]

let drawn: { colours: string; dark: Map<string, string> } | undefined
/**
 * A carrier's colour on the dark theme, its bars' and its dots' alike: `darkBars` of every carrier there is, worked
 * out when first asked for and again once a carrier is added or given another colour (a deployment's own, as it
 * starts or by an extension). A colour no carrier has is lightened on its own.
 */
export function darkCarrier(color: string) {
  const palette = Object.values(CARRIERS).map((c) => c.color)
  const colours = palette.join()
  if (drawn?.colours !== colours) drawn = { colours, dark: new Map(darkBars(palette).map((c, k) => [palette[k], c])) }
  return drawn.dark.get(color) ?? darkBar(color)
}

/** A carrier's colour as it is now, on the dark theme (`dark`) as `darkCarrier` draws it: for what is drawn outside React. */
export const carrierFill = (id: CarrierId, dark: boolean) => (dark ? darkCarrier(CARRIERS[id].color) : CARRIERS[id].color)

/** A carrier's dot (the `carrier-dot` class, index.css): its colour, solid, and on the dark theme `darkCarrier`. */
export const dotStyle = (color: string) => ({ '--dot': color, '--dot-dark': darkCarrier(color) }) as CSSProperties
