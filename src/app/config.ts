import type { Lang } from '../i18n'
import { isQualityMode, type QualityMode } from '../scene/quality'
import { startupState } from './startup'

/**
 * How this instance of the view is set up.
 *
 * Lindworm is meant to be a module of something larger, so what it shows and
 * what it lets people do is configuration, not code. Settings come from four
 * places, each overriding the one before:
 *
 *   1. defaults                         everything on, the demo, the reader's language
 *   2. build-time settings              VITE_WORLD_SOURCE, VITE_API_BASE, VITE_EMBED_ORIGINS
 *   3. the deployment's config          `lindworm.config.json` beside index.html, or a
 *                                       `window.LINDWORM_CONFIG` object set before the app loads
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
  /** Going back in time through what the view has watched. */
  'replay',
  /** The way a picked thing has come, on the ground behind it. Needs `replay`, which keeps it. */
  'trail',
  /** Where it has been busy, on the ground. Needs `replay`, which keeps the ways. */
  'busy',
  /** Trying out changed assumptions on a projection from now. */
  'whatIf',
  /** Looking at the sun and at the shadows, for a world that says where on the earth it is. */
  'sun',
  /** Screenshot and full screen. */
  'capture',
  /** Operator commands. Off makes the view read-only, for hosts that only want to show. */
  'actions',
] as const
export type Feature = (typeof FEATURES)[number]

/** What `lindworm.config.json` (or `window.LINDWORM_CONFIG`) may contain. Every field is optional. */
export interface LindwormConfig {
  /** For editors: points at `lindworm.config.schema.json`. Ignored by the view. */
  $schema?: string
  /** Product name shown in the top bar and the page title. */
  brand?: { name?: string }
  /** Who is signed in, for the top bar. `null` hides the account chip. */
  user?: { name: string; role?: string } | null
  /** Starting language and theme; the reader can still change them. */
  language?: Lang
  theme?: Theme
  /** Which business the view shows: the id of a domain this build has. The warehouse, without one. */
  domain?: string
  /** With the domain `model`: the name of a model this build comes with, the address of a model file, or the model itself. */
  model?: string | object
  source?: 'demo' | 'live'
  apiBase?: string
  ui?: UiMode
  features?: Partial<Record<Feature, boolean>>
  /**
   * The sites, which are business data and differ per customer: display names, `enabled: false` for one this
   * deployment does not have, and whatever else the domain reads (the warehouse lays out whole sites from it).
   */
  sites?: Record<string, { name?: string; address?: string; kind?: string; enabled?: boolean; [setting: string]: unknown }>
  /** Where the sites are, as the card of them all names it. */
  region?: string
  /** Origins allowed to drive the view from a frame, in addition to its own. */
  embedOrigins?: string[]
  /**
   * Rendering quality: `auto` (the default) adapts to the device, a tier name
   * pins it. `?quality=` overrides it for one page load.
   */
  quality?: QualityMode
  /** What the customer's own catalogue adds to the domain's (the warehouse's carriers and products). */
  catalog?: Record<string, Record<string, object>>
  /** Languages beyond English and Chinese: a label for the switch and the translated strings. */
  languages?: Record<string, { label?: string; locale?: string; messages?: Record<string, string> }>
  /** Rewording for a language that exists, keyed by the English source string. */
  messages?: Record<string, Record<string, string>>
  /** Thresholds of the built-in alert rules (the warehouse's are `ALERT_RULES` in its `sim/alerts.ts`). */
  alerts?: Record<string, number>
  /** ES modules to load at start-up, each default-exporting an extension function (see `app/extensions.ts`). */
  extensions?: string[]
}

export interface AppConfig {
  brand: { name: string }
  user: { name: string; role?: string } | null
  language?: Lang
  theme?: Theme
  domain?: string
  model?: string | object
  /** Follow a backend instead of running the demo. */
  live: boolean
  /** Base URL of the backend; empty where none is given, and then the domain's own (`/api/v1` for the warehouse). */
  apiBase: string
  ui: UiMode
  features: Record<Feature, boolean>
  sites: NonNullable<LindwormConfig['sites']>
  region?: string
  /** Show the frame-rate readout. */
  stats: boolean
  embedOrigins: string[]
  quality: QualityMode
  catalog: NonNullable<LindwormConfig['catalog']>
  languages: NonNullable<LindwormConfig['languages']>
  messages: NonNullable<LindwormConfig['messages']>
  alerts: NonNullable<LindwormConfig['alerts']>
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

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** Who a demo shows as signed in. Nobody real: left out where the rest of the view is (`signedIn`). */
export const DEMO_USER: NonNullable<AppConfig['user']> = { name: 'Alex Chen', role: 'Operations Manager' }

/** The signed-in person a deployment names: `null` for nobody, anything unreadable for the default. */
function userOf(value: unknown): AppConfig['user'] {
  if (value === null) return null
  const user = record(value as { name?: unknown; role?: unknown } | undefined)
  const name = text(user.name)?.trim()
  if (!name) return DEMO_USER
  const role = text(user.role)?.trim()
  return role ? { name, role } : { name }
}

/**
 * Works the settings out from a deployment config, the build environment and
 * a query string. Pure, so the precedence rules can be tested. The file is
 * hand-written JSON: a field of the wrong type is ignored, never a reason to
 * fail, so one typo cannot keep the rest of the settings from applying.
 */
export function resolveConfig(file: LindwormConfig, env: Record<string, string | undefined>, search: string): AppConfig {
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
  for (const [name, on] of Object.entries(record(file.features))) if (isFeature(name) && typeof on === 'boolean') features[name] = features[name] && on
  // …and a URL may only take more away: `?features=-kpi,-actions`.
  for (const item of (q.get('features') ?? '').split(',')) {
    const name = item.trim().replace(/^-/, '')
    if (item.trim().startsWith('-') && isFeature(name)) features[name] = false
  }

  // A deployment that says where its data comes from means it. Without that, `?source=` chooses,
  // which is how a build that is live by default is opened on the demo and the other way round.
  const source = text(file.source) ?? q.get('source') ?? env.VITE_WORLD_SOURCE
  return {
    brand: { name: text(record(file.brand).name)?.trim() || 'Lindworm' },
    user: file.user === undefined ? userOf({}) : userOf(file.user),
    // Whether the language exists is known only once the deployment's own have been registered.
    language: typeof file.language === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(file.language) ? file.language : undefined,
    theme: file.theme === 'light' || file.theme === 'dark' ? file.theme : undefined,
    domain: text(file.domain)?.trim() || q.get('domain')?.trim() || undefined,
    // A URL may pick among the models of the build, never name an address to load one from.
    model: typeof file.model === 'string' ? file.model.trim() || undefined : file.model && typeof file.model === 'object' ? file.model : /^[\w-]+$/.exec(q.get('model') ?? '')?.[0],
    live: source === 'live',
    apiBase: text(file.apiBase)?.trim() || env.VITE_API_BASE || '',
    ui,
    features,
    sites: record(file.sites),
    region: text(file.region)?.trim() || undefined,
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

/** How long the config file may take before the view starts without it. */
export const CONFIG_TIMEOUT_MS = 10_000

export type ConfigRead = { state: 'none' } | { state: 'loaded'; file: LindwormConfig } | { state: 'unreadable'; reason: string }

/**
 * Fetches the deployment's config file and says what came of it. No file is
 * a 404, or the app itself in its place (a dev server or a single-page host
 * answers any path with it). Anything else that is not a JSON object — an
 * error status, a body that does not parse, no answer in time — is a file
 * that is there and could not be used.
 */
export async function readConfigFile(url: string, fetcher: typeof fetch = fetch, timeoutMs = CONFIG_TIMEOUT_MS): Promise<ConfigRead> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetcher(url, { cache: 'no-cache', signal: controller.signal })
    if (res.status === 404) return { state: 'none' }
    if (!res.ok) return { state: 'unreadable', reason: `the server answered ${res.status}` }
    if ((res.headers.get('content-type') ?? '').includes('text/html')) return { state: 'none' }
    // Some hosts serve .json as text/plain or octet-stream: the content decides, not the label.
    let value: unknown
    try {
      value = JSON.parse(await res.text())
    } catch (error) {
      // A body that stopped arriving is a timeout, not bad JSON.
      if (controller.signal.aborted) throw error
      return { state: 'unreadable', reason: 'it is not valid JSON' }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { state: 'unreadable', reason: 'it is not a JSON object' }
    return { state: 'loaded', file: value as LindwormConfig }
  } catch {
    return { state: 'unreadable', reason: controller.signal.aborted ? `it did not arrive within ${timeoutMs / 1000} s` : 'it could not be fetched' }
  } finally {
    clearTimeout(timer)
  }
}

/** Reads the deployment's config, if there is one, and settles the settings. What came of it is in `startupState.config`. */
export async function loadConfig(): Promise<AppConfig> {
  const given: unknown = (globalThis as { LINDWORM_CONFIG?: LindwormConfig }).LINDWORM_CONFIG
  const read: ConfigRead =
    given === undefined
      ? await readConfigFile(`${import.meta.env.BASE_URL}lindworm.config.json`)
      : given && typeof given === 'object' && !Array.isArray(given)
        ? { state: 'loaded', file: given as LindwormConfig }
        : { state: 'unreadable', reason: 'LINDWORM_CONFIG is not an object' }
  startupState.config = read.state
  if (read.state === 'unreadable') console.error(`[lindworm] the config could not be used (${read.reason}); using the defaults`)
  return Object.assign(config, resolveConfig(read.state === 'loaded' ? read.file : {}, import.meta.env, location.search))
}

type SiteLabels = Partial<Record<'name' | 'address' | 'kind', string>>

/**
 * The names a deployment gives the sites this build has. Only those sites and
 * only the three label fields are read, as own keys: a key such as
 * `"__proto__"` in the config file names nothing and changes nothing.
 */
export function siteLabels(sites: AppConfig['sites'], known: readonly string[]): [string, SiteLabels][] {
  const out: [string, SiteLabels][] = []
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
