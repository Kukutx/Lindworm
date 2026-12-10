import { SITE_ORDER } from '../data/sites'
import type { Lang } from '../i18n'
import type { OpsTab, Projection, Theme } from '../store/useStore'
import type { EntityKind, EntityRef, SiteId } from '../types'

/**
 * What a link can say about the view. Everything is optional: a bare URL is
 * the default view, and a link only carries what differs from it.
 *
 *   ?site=WH-03                 open on a site
 *   ?view=network               open on the network overview
 *   ?select=truck:TRK-2148      select something (and go to its site)
 *   ?tab=timeline               docks | forklifts | trucks | timeline
 *   ?lens=iso                   isometric lens (default: perspective)
 *   ?inside=WH-02               open inside a building
 *   ?lang=zh  ?theme=dark       language and theme, when a host wants to set them
 *   ?tour=1                     start the unattended tour
 *   ?ui=compact | none          how much of the interface to draw (see app/config.ts)
 */
export interface ViewState {
  site?: SiteId
  network?: boolean
  select?: EntityRef
  tab?: OpsTab
  lens?: Projection
  inside?: SiteId
  lang?: Lang
  theme?: Theme
  tour?: boolean
}

const SITES: readonly string[] = SITE_ORDER
const KINDS: readonly string[] = ['site', 'truck', 'forklift', 'pallet', 'dock', 'charger', 'container']
const TABS: readonly string[] = ['docks', 'forklifts', 'trucks', 'timeline']
/** The parameters this module owns; anything else in the URL is left alone. */
const OWNED = ['site', 'view', 'select', 'tab', 'lens', 'inside']

const flag = (value: string | null) => value === '1' || value === 'true' || value === ''

/** Reads a view from a query string. Anything unrecognised is ignored, never an error. */
export function parseView(search: string): ViewState {
  const q = new URLSearchParams(search)
  const view: ViewState = {}

  const site = q.get('site')
  if (site && SITES.includes(site)) view.site = site as SiteId
  if (q.get('view') === 'network') view.network = true

  const select = q.get('select')
  if (select) {
    const at = select.indexOf(':')
    const kind = select.slice(0, at)
    const id = select.slice(at + 1)
    if (at > 0 && id && KINDS.includes(kind)) view.select = { kind: kind as EntityKind, id }
  }

  const tab = q.get('tab')
  if (tab && TABS.includes(tab)) view.tab = tab as OpsTab

  const lens = q.get('lens')
  if (lens === 'iso' || lens === 'isometric') view.lens = 'isometric'
  else if (lens === 'persp' || lens === 'perspective') view.lens = 'perspective'

  const inside = q.get('inside')
  if (inside && SITES.includes(inside)) view.inside = inside as SiteId
  if (q.has('tour')) view.tour = flag(q.get('tour'))

  const lang = q.get('lang')
  // Any language code is carried; whether the deployment has it is decided where it is applied.
  if (lang && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(lang)) view.lang = lang
  const theme = q.get('theme')
  if (theme === 'light' || theme === 'dark') view.theme = theme

  return view
}

/**
 * One try at a linked selection, on a change of the store: held while a hall
 * is entered behind its curtain (stepping in clears any pick), then made; one
 * the world does not hold yet is tried again for the first `TRIES` ticks, as
 * a live world arrives a moment after the page. Returns what is still waiting.
 */
export function trySelect(wanted: EntityRef, state: { veil: boolean; tick: number }, select: (ref: EntityRef) => boolean): EntityRef | null {
  if (state.veil) return wanted
  return !select(wanted) && state.tick < TRIES ? wanted : null
}
const TRIES = 40

/**
 * A link's pick, tried on each change of the store (see trySelect). Says whether it was
 * handled here: while it waits, and on the change it is made in, the URL is left alone.
 */
export function linkedPick(first: EntityRef | null, select: (ref: EntityRef) => boolean) {
  let pending = first
  return (state: { veil: boolean; tick: number }) => {
    if (!pending) return false
    // Cleared first: making the pick changes the store, which calls back here at once.
    const wanted = pending
    pending = null
    pending = trySelect(wanted, state, select)
    return true
  }
}

/**
 * Writes a view back into a query string, keeping every parameter this module
 * does not own (`source`, `ui`, `lang`…) exactly as it was. Language and theme
 * are deliberately not written: a shared link should open in the reader's own.
 */
export function formatView(view: ViewState, search = ''): string {
  const q = new URLSearchParams(search)
  for (const key of OWNED) q.delete(key)

  if (view.network) q.set('view', 'network')
  else if (view.select) q.set('select', `${view.select.kind}:${view.select.id}`)
  // A selection already implies its site.
  if (view.site && !view.network && !view.select && !view.inside && view.site !== SITE_ORDER[0]) q.set('site', view.site)
  if (view.tab && view.tab !== 'docks') q.set('tab', view.tab)
  if (view.lens === 'isometric') q.set('lens', 'iso')
  if (view.inside) q.set('inside', view.inside)

  // Keep ids readable: `truck:TRK-2148`, not `truck%3ATRK-2148`.
  const text = q.toString().replace(/%3A/gi, ':').replace(/%20/g, '+')
  return text ? `?${text}` : ''
}
