import { reducedMotion } from '../../app/motion'

/**
 * Brings the line of the open card marked `data-part` into view and lights it up for a moment: what an alert is
 * about. The card may still be on its way, so it is looked for over the next frames.
 */
export function pointOut(part: string, frames = 40) {
  const line = document.querySelector<HTMLElement>(`[data-part="${CSS.escape(part)}"]`)
  if (!line || line.closest('[inert]')) {
    if (frames > 0) requestAnimationFrame(() => pointOut(part, frames - 1))
    return
  }
  line.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
  line.classList.add('pointed-out')
  setTimeout(() => line.classList.remove('pointed-out'), 2400)
}
