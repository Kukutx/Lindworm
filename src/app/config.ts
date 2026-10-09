/**
 * How this instance of the view was asked to run. Read once at start-up from
 * the URL and from build-time settings; nothing here changes while the page
 * is open.
 */
export type UiMode = 'full' | 'compact' | 'none'

export interface AppConfig {
  /** Follow a backend instead of running the demo. */
  live: boolean
  apiBase: string
  /**
   * How much interface to draw around the scene:
   *   full     everything (default)
   *   compact  the scene, the detail card and the camera controls — for a panel inside another product
   *   none     the scene alone — for a host that draws its own interface and drives the view through the bridge
   */
  ui: UiMode
  /** Show the frame-rate readout. */
  stats: boolean
  /**
   * Origins allowed to drive the view through postMessage when it is embedded
   * in an iframe. Build-time only (VITE_EMBED_ORIGINS, comma-separated): a URL
   * parameter would let any page that frames the view name itself as trusted.
   * The page's own origin is always allowed.
   */
  embedOrigins: string[]
}

function read(): AppConfig {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
  const env = import.meta.env
  const ui = q.get('ui')
  return {
    live: q.get('source') === 'live' || (q.get('source') !== 'demo' && env.VITE_WORLD_SOURCE === 'live'),
    apiBase: env.VITE_API_BASE || '/api/v1',
    ui: ui === 'compact' || ui === 'none' ? ui : 'full',
    stats: q.has('stats'),
    embedOrigins: String(env.VITE_EMBED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  }
}

export const config: AppConfig = read()
