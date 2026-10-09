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
