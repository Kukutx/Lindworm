/**
 * Whether the person has asked their system for less motion. The view then
 * keeps what informs (vehicles still drive, because that is the data) and
 * drops what only decorates: the camera cuts instead of gliding, panels do
 * not slide in, and nothing pulses.
 */
const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

let reduced = query?.matches ?? false
query?.addEventListener?.('change', (e) => {
  reduced = e.matches
})

export const reducedMotion = () => reduced

/**
 * Whether a flashing light is lit at `seconds`: `rate` flashes a second, lit
 * for `duty` of each. With less motion asked for it stays lit, so what it
 * signals still shows.
 */
export const lit = (seconds: number, rate: number, duty: number, offset = 0) => reduced || (seconds * rate + offset) % 1 < duty

/** A gentle swing between -1 and 1, for pulsing and bobbing. With less motion asked for it holds at `rest`. */
export const swing = (seconds: number, rate: number, offset = 0, rest = 0) => (reduced ? rest : Math.sin(seconds * rate + offset))
