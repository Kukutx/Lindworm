import type { CarrierInput, ProductInput } from '../data/catalog'
import type { Lang } from '../i18n'
import { isQualityMode, type QualityMode } from '../scene/quality'
import type { SiteId } from '../types'

/**
 * How this instance of the view is set up.
 *
 * WareTrack is meant to be a module of something larger, so what it shows and
 * what it lets people do is configuration, not code. Settings come from four
 * places, each overriding the one before:
 *
 *   1. defaults                         everything on, the demo, the reader's language
 *   2. build-time settings              VITE_WORLD_SOURCE, VITE_API_BASE, VITE_EMBED_ORIGINS
 *   3. the deployment's config          `waretrack.config.json` beside index.html, or a
 *                                       `window.WARETRACK_CONFIG` object set before the app loads
 *   4. the URL                          ?source= ?ui= ?features= ?stats
 *
 * The URL is under the control of whoever opens or frames the page, so it may
 * only narrow what the deployment allows: it can switch features off, never
 * on; it can ask for less interface (`ui`), never more; it cannot name trusted
 * origins; and it chooses between the demo and a backend only where the
 * deployment has not.
 */
export type UiMode = 'full' | 'compact' | 'none'
export type Theme = 'light' | 'dark'

/** Every part of the interface and every capability that can be switched off. */
export const FEATURES = [
  'topbar',
  'search',
  'notifications',
  'account',
  'kpi',
  'detail',
  'controls',
  'minimap',
  'tracker',
  'operations',
  'timeline',
  /** Stepping inside a building. */
  'interior',
  'tour',
  /** Screenshot and full screen. */
  'capture',
  /** Operator commands. Off makes the view read-only, for hosts that only want to show. */
  'actions',
] as const
export type Feature = (typeof FEATURES)[number]

/** What `waretrack.config.json` (or `window.WARETRACK_CONFIG`) may contain. Every field is optional. */
export interface WareTrackConfig {
  /** For editors: points at `waretrack.config.schema.json`. Ignored by the view. */
  $schema?: string
  /** Product name shown in the top bar and the page title. */
  brand?: { name?: string }
  /** Who is signed in, for the top bar. `null` hides the account chip. */
  user?: { name: string; role?: string } | null
  /** Starting language and theme; the reader can still change them. */
  language?: Lang
  theme?: Theme
  source?: 'demo' | 'live'
  apiBase?: string
  ui?: UiMode
  features?: Partial<Record<Feature, boolean>>
  /**
   * Display names for the sites, which are business data and differ per
   * customer; and `enabled: false` for a site this deployment does not have.
   */
  sites?: Partial<Record<SiteId, { name?: string; address?: string; kind?: string; enabled?: boolean }>>
  /** Origins allowed to drive the view from a frame, in addition to its own. */
  embedOrigins?: string[]
  /**
   * Rendering quality: `auto` (the default) adapts to the device, a tier name
   * pins it. `?quality=` overrides it for one page load.
   */
  quality?: QualityMode
  /** Carriers and products of the customer's own, beside the built-in ones. */
  catalog?: { carriers?: Record<string, CarrierInput>; products?: Record<string, ProductInput> }
  /** Languages beyond English and Chinese: a label for the switch and the translated strings. */
  languages?: Record<string, { label?: string; locale?: string; messages?: Record<string, string> }>
  /** Rewording for a language that exists, keyed by the English source string. */
  messages?: Record<string, Record<string, string>>
  /** Thresholds of the built-in alert rules (see `ALERT_RULES` in `src/sim/alerts.ts`). */
  alerts?: Record<string, number>
  /** ES modules to load at start-up, each default-exporting an extension function (see `app/extensions.ts`). */
  extensions?: string[]
}

export interface AppConfig {
  brand: { name: string }
  user: { name: string; role?: string } | null
  language?: Lang
  theme?: Theme
  /** Follow a backend instead of running the demo. */
  live: boolean
  apiBase: string
  ui: UiMode
  features: Record<Feature, boolean>
  sites: NonNullable<WareTrackConfig['sites']>
  /** Show the frame-rate readout. */
  stats: boolean
  embedOrigins: string[]
  quality: QualityMode
  catalog: NonNullable<WareTrackConfig['catalog']>
  languages: NonNullable<WareTrackConfig['languages']>
  messages: NonNullable<WareTrackConfig['messages']>
  alerts: NonNullable<WareTrackConfig['alerts']>
  extensions: string[]
}

const ALL_ON = Object.fromEntries(FEATURES.map((f) => [f, true])) as Record<Feature, boolean>
/** What each `ui` preset leaves on. */
const PRESET: Record<UiMode, Feature[] | 'all'> = {
  full: 'all',
  // a panel inside another product: the scene, what is selected, and how to move around
  compact: ['detail', 'controls', 'interior', 'actions'],
  // a host that draws its own interface and drives the view through the API
  none: ['interior', 'actions'],
}

/** A plain object, or an empty one in its place. */
const record = <T extends object>(value: T | undefined): T => (value && typeof value === 'object' && !Array.isArray(value) ? value : ({} as T))

const isFeature = (name: string): name is Feature => (FEATURES as readonly string[]).includes(name)
const origins = (value: unknown): string[] => (Array.isArray(value) ? value : String(value ?? '').split(',')).map((s) => String(s).trim()).filter(Boolean)

/**
 * Works the settings out from a deployment config, the build environment and
 * a query string. Pure, so the precedence rules can be tested.
 */
export function resolveConfig(file: WareTrackConfig, env: Record<string, string | undefined>, search: string): AppConfig {
  const q = new URLSearchParams(search)

  // `ui` only ever goes one way from a URL: towards less interface than the deployment draws.
  const mode = (value: unknown): UiMode => (value === 'compact' || value === 'none' ? value : 'full')
  const LESS: Record<UiMode, number> = { full: 0, compact: 1, none: 2 }
  const [deployed, asked] = [mode(file.ui), mode(q.get('ui'))]
  const ui: UiMode = LESS[asked] > LESS[deployed] ? asked : deployed

  const features = { ...ALL_ON }
  const preset = PRESET[ui]
  if (preset !== 'all') for (const f of FEATURES) features[f] = preset.includes(f)
  // The deployment decides what exists at all…
  for (const [name, on] of Object.entries(file.features ?? {})) if (isFeature(name) && typeof on === 'boolean') features[name] = features[name] && on
  // …and a URL may only take more away: `?features=-kpi,-actions`.
  for (const item of (q.get('features') ?? '').split(',')) {
    const name = item.trim().replace(/^-/, '')
    if (item.trim().startsWith('-') && isFeature(name)) features[name] = false
  }

  // A deployment that says where its data comes from means it. Without that, `?source=` chooses,
  // which is how a build that is live by default is opened on the demo and the other way round.
  const source = file.source ?? q.get('source') ?? env.VITE_WORLD_SOURCE
  return {
    brand: { name: file.brand?.name?.trim() || 'WareTrack' },
    user: file.user === null ? null : (file.user ?? { name: 'Alex Chen', role: 'Operations Manager' }),
    // Whether the language exists is known only once the deployment's own have been registered.
    language: typeof file.language === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(file.language) ? file.language : undefined,
    theme: file.theme === 'light' || file.theme === 'dark' ? file.theme : undefined,
    live: source === 'live',
    apiBase: file.apiBase || env.VITE_API_BASE || '/api/v1',
    ui,
    features,
    sites: file.sites ?? {},
    stats: q.has('stats'),
    embedOrigins: [...new Set([...origins(env.VITE_EMBED_ORIGINS), ...origins(file.embedOrigins)])],
    quality: [q.get('quality'), file.quality].find(isQualityMode) ?? 'auto',
    catalog: record(file.catalog),
    languages: record(file.languages),
    messages: record(file.messages),
    alerts: record(file.alerts),
    extensions: Array.isArray(file.extensions) ? file.extensions.filter((url): url is string => typeof url === 'string' && url.length > 0) : [],
  }
}

/** The live settings. Filled in by `loadConfig()` before anything is drawn. */
export const config: AppConfig = resolveConfig({}, {}, '')

/** Reads the deployment's config, if there is one, and settles the settings. */
export async function loadConfig(): Promise<AppConfig> {
  let file: WareTrackConfig = (globalThis as { WARETRACK_CONFIG?: WareTrackConfig }).WARETRACK_CONFIG ?? {}
  if (!(globalThis as { WARETRACK_CONFIG?: WareTrackConfig }).WARETRACK_CONFIG) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}waretrack.config.json`, { cache: 'no-cache' })
      // A dev server answers a missing file with the app shell; only JSON counts.
      if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) file = await res.json()
    } catch {
      // no config file: the defaults stand
    }
  }
  if (!file || typeof file !== 'object') file = {}
  return Object.assign(config, resolveConfig(file, import.meta.env, location.search))
}

type SiteLabels = Partial<Record<'name' | 'address' | 'kind', string>>

/**
 * The names a deployment gives the sites this build has. Only those sites and
 * only the three label fields are read, as own keys: a key such as
 * `"__proto__"` in the config file names nothing and changes nothing.
 */
export function siteLabels(sites: AppConfig['sites'], known: readonly SiteId[]): [SiteId, SiteLabels][] {
  const out: [SiteId, SiteLabels][] = []
  for (const id of known) {
    const entry: unknown = Object.hasOwn(sites, id) ? sites[id] : undefined
    if (!entry || typeof entry !== 'object') continue
    const labels: SiteLabels = {}
    for (const key of ['name', 'address', 'kind'] as const) {
      const value = Object.hasOwn(entry, key) ? (entry as SiteLabels)[key] : undefined
      if (typeof value === 'string') labels[key] = value
    }
    out.push([id, labels])
  }
  return out
}

/** Shorthand for the question asked all over the interface. */
export const has = (feature: Feature) => config.features[feature]
