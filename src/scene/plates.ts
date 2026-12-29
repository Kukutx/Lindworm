import { domain } from '../domain'

/** A site's plate as drawn, in px of the layout (before the interface's scale). */
export interface PlateSize {
  w: number
  h: number
}

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text) e.textContent = text
  return e
}

/** A copy of a site's plate as `SitePlate` (Overlays.tsx) draws it: its live card, or its name pill. */
function plateCopy(id: string, card: boolean) {
  const { name } = domain().place(id)
  if (!card) {
    const pill = el('button', 'world-pill world-pill--site')
    pill.append(el('b', '', id), el('span', '', name))
    return pill
  }
  const line = domain().card(id)
  const plate = el('button', 'site-card')
  const head = el('span', 'site-card__head')
  head.append(el('i', '', id), el('b', '', name))
  const meta = el('span', 'site-card__meta')
  meta.append(...line.lines.map((words) => el('span', '', words)))
  // With room for the last word, which comes and goes (trucks on their way, as they set off and arrive).
  const extra = line.extra ?? line.extraRoom
  if (extra) meta.append(el('em', '', extra))
  plate.append(head)
  if (line.pct !== undefined) {
    const bar = el('span', 'site-card__bar')
    bar.append(el('span'))
    plate.append(bar)
  }
  plate.append(meta)
  return plate
}

/** Whether the page's fonts are still coming in: plates measured now may be drawn another size once they are. */
export const fontsLoading = () => typeof document !== 'undefined' && document.fonts?.status === 'loading'

/**
 * How large the sites' plates are drawn: their live cards (`card`), as a desktop's network view shows
 * them, or their name pills. Measured from copies laid out out of sight with the plates' own styles
 * (index.css), in the language and the fonts the page has; null without a page.
 */
export function plateSizes(ids: readonly string[], card: boolean): PlateSize[] | null {
  if (typeof document === 'undefined' || !document.body) return null
  const host = el('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none'
  const copies = ids.map((id) => {
    const copy = plateCopy(id, card)
    // Unscaled: the camera scales them with the interface.
    copy.style.zoom = '1'
    copy.style.animation = 'none'
    host.append(copy)
    return copy
  })
  document.body.append(host)
  const sizes = copies.map((copy) => {
    const r = copy.getBoundingClientRect()
    return { w: r.width, h: r.height }
  })
  host.remove()
  return sizes
}
