import { config, has } from '../app/config'
import { CARRIERS } from '../data/catalog'
import { SITES, SITE_ORDER } from '../data/sites'
import type { Lang } from '../i18n'
import type { Command, CommandResult } from '../protocol/contract'
import { computeAlerts, type Alert } from '../sim/alerts'
import { send } from '../sim/actions'
import { worldSource } from '../sim/source'
import { alertText, fmtClock, siteStats, truckMinutesLeft } from '../sim/view'
import { world } from '../sim/world'
import { useStore, type Projection, type Theme } from '../store/useStore'
import type { EntityRef, SiteId } from '../types'
import { TOOLS, callTool, type ToolResult } from './tools'
import type { ToolSpec } from '../protocol/tools'

/**
 * The view as a component of something larger.
 *
 * A host — an ERP screen, a CRM side panel, an AI assistant — talks to the
 * view through one small API. In the same page it is `window.WareTrack`; from
 * outside an iframe it is the same calls over postMessage:
 *
 *   → { waretrack: 1, id: 7, method: 'select', params: [{ kind: 'truck', id: 'TRK-2148' }] }
 *   ← { waretrack: 1, id: 7, ok: true, result: null }
 *   ← { waretrack: 1, event: 'selection', data: { kind: 'truck', id: 'TRK-2148' } }
 *
 * `getState()` returns a compact, self-describing summary of the yard — the
 * thing to hand a language model that has been asked "which bay is free?" —
 * and the other methods are what it can then do about it.
 */
export const BRIDGE_VERSION = 1

export interface StateSummary {
  version: number
  /** Local time at the sites, HH:MM, and the same in minutes since midnight. */
  clock: string
  clockMinutes: number
  source: 'demo' | 'live'
  link: string
  language: Lang
  theme: Theme
  view: { site: SiteId; network: boolean; inside: SiteId | null; selection: EntityRef | null; graphics: 'ok' | 'lost' | 'failed' }
  sites: { id: SiteId; name: string; kind: string; fillPercent: number; stock: number; capacity: number; docksBusy: number; docksTotal: number; trucksOnSite: number; trucksInbound: number; alerts: number }[]
  docks: { id: string; site: SiteId; label: string; closed: boolean; truck: string | null }[]
  /** `status` is enroute | gate | docking | working | departing. */
  trucks: { id: string; site: SiteId; dock: string; carrier: string; flow: 'inbound' | 'outbound'; status: string; held: boolean; palletsDone: number; palletsTotal: number; minutesLeft: number }[]
  forklifts: { id: string; site: SiteId; status: string; battery: number; truck: string | null; resting: boolean }[]
  alerts: { id: string; code: string; severity: string; text: string; ref: EntityRef | null; since: string }[]
}

export interface BridgeEvents {
  ready: { version: number }
  selection: EntityRef | null
  site: { site: SiteId; network: boolean; inside: SiteId | null }
  alerts: StateSummary['alerts']
}

export interface HostApi {
  version: number
  getState(): StateSummary
  /** Selects and flies to an entity; `null` clears the selection. Returns false if it does not exist. */
  select(ref: EntityRef | null): boolean
  goToSite(id: SiteId): boolean
  showNetwork(): void
  setLanguage(lang: Lang): void
  setTheme(theme: Theme): void
  setLens(lens: Projection): void
  /** Steps inside a building, and back out to the yard. */
  enterSite(id: SiteId): boolean
  exitSite(): void
  setTour(on: boolean): void
  /** An operator action, exactly as the detail cards send it. */
  command(command: Command): Promise<CommandResult>
  /** The API as tool definitions for a language model, and the way to run one (see `tools.ts`). */
  tools(): ToolSpec[]
  callTool(name: string, input?: unknown): Promise<ToolResult>
  /** Subscribes to an event; returns the function that unsubscribes. */
  on<K extends keyof BridgeEvents>(event: K, handler: (data: BridgeEvents[K]) => void): () => void
}

const describeAlert = (a: Alert): StateSummary['alerts'][number] => ({ id: a.id, code: a.code, severity: a.severity, text: alertText(a), ref: a.ref, since: fmtClock(a.since) })

export function summarise(): StateSummary {
  const s = useStore.getState()
  const alerts = computeAlerts()
  return {
    version: BRIDGE_VERSION,
    clock: fmtClock(world.clock),
    clockMinutes: Math.round(world.clock * 10) / 10,
    source: worldSource().live ? 'live' : 'demo',
    link: world.link,
    language: s.lang,
    theme: s.theme,
    view: { site: s.activeSite, network: s.overview, inside: s.inside, selection: s.selection, graphics: s.graphics },
    sites: SITE_ORDER.map((id) => {
      const st = siteStats(id)
      return {
        id,
        name: st.site.name,
        kind: st.site.kind,
        fillPercent: st.pct,
        stock: st.site.stock,
        capacity: st.site.capacity,
        docksBusy: st.busy,
        docksTotal: st.docks.length,
        trucksOnSite: st.onSite,
        trucksInbound: st.arriving,
        alerts: alerts.filter((a) => a.siteId === id && a.severity !== 'info').length,
      }
    }),
    docks: world.docks.map((d) => ({ id: d.id, site: d.siteId, label: d.label, closed: d.closed, truck: d.truckId })),
    trucks: world.trucks
      .filter((t) => t.phase !== 'scheduled')
      .map((t) => ({
        id: t.id,
        site: t.siteId,
        dock: t.dockId,
        carrier: CARRIERS[t.carrier].name,
        flow: t.flow,
        status: t.phase,
        held: t.held,
        palletsDone: t.done,
        palletsTotal: t.total,
        minutesLeft: truckMinutesLeft(t),
      })),
    forklifts: world.forklifts.map((f) => ({ id: f.id, site: f.siteId, status: f.state, battery: Math.round(f.battery), truck: f.truckId, resting: f.resting })),
    alerts: alerts.map(describeAlert),
  }
}

const exists = (ref: EntityRef) => {
  switch (ref.kind) {
    case 'site':
      return ref.id in SITES
    case 'truck':
      return world.trucks.some((t) => t.id === ref.id && t.phase !== 'scheduled')
    case 'forklift':
      return world.forklifts.some((f) => f.id === ref.id)
    case 'pallet':
      return world.pallets.some((p) => p.id === ref.id)
    case 'dock':
      return world.docks.some((d) => d.id === ref.id)
    case 'charger':
      return world.chargers.some((c) => c.id === ref.id)
    case 'container':
      return world.containers.some((c) => c.id === ref.id)
    default:
      return false
  }
}

type Handlers = { [K in keyof BridgeEvents]: Set<(data: BridgeEvents[K]) => void> }

export function createHostApi(): { api: HostApi; emit: <K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]) => void } {
  const handlers: Handlers = { ready: new Set(), selection: new Set(), site: new Set(), alerts: new Set() }
  const store = () => useStore.getState()

  const api: HostApi = {
    version: BRIDGE_VERSION,
    getState: summarise,
    select(ref) {
      if (ref === null) {
        store().select(null)
        return true
      }
      if (!ref || typeof ref.kind !== 'string' || typeof ref.id !== 'string' || !exists(ref)) return false
      store().select({ kind: ref.kind, id: ref.id })
      return true
    },
    goToSite(id) {
      if (!(id in SITES)) return false
      store().goToSite(id)
      return true
    },
    showNetwork: () => store().goOverview(),
    setLanguage(lang) {
      if (lang === 'en' || lang === 'zh') store().setLang(lang)
    },
    setTheme(theme) {
      if (theme === 'light' || theme === 'dark') store().setTheme(theme)
    },
    setLens(lens) {
      if (lens === 'perspective' || lens === 'isometric') store().setProjection(lens)
    },
    enterSite(id) {
      if (!(id in SITES) || !has('interior')) return false
      store().enterSite(id)
      return true
    },
    exitSite: () => store().exitSite(),
    setTour: (on) => store().setTour(!!on),
    command: (command) => send(command),
    // A read-only view does not offer what it would only refuse.
    tools: () => (has('actions') ? TOOLS : TOOLS.filter((tool) => tool.effect !== 'operation')),
    callTool: (name, input) => callTool(api, name, input),
    on(event, handler) {
      handlers[event].add(handler)
      return () => handlers[event].delete(handler)
    },
  }

  return {
    api,
    emit(event, data) {
      for (const handler of handlers[event]) handler(data)
    },
  }
}

/** Methods a framing page may call. `on` is replaced by events posted to the parent. */
const REMOTE: ReadonlySet<string> = new Set(['getState', 'select', 'goToSite', 'showNetwork', 'setLanguage', 'setTheme', 'setLens', 'enterSite', 'exitSite', 'setTour', 'command', 'tools', 'callTool'])

/** True for the page's own origin and for the origins the build was told to trust. */
export const trusted = (origin: string, own: string, allowed: readonly string[]) => origin === own || allowed.includes(origin)

/**
 * Installs the API on `window.WareTrack`, starts announcing changes, and —
 * when the view is framed by a trusted page — answers its messages.
 * Returns the function that takes it all down again.
 */
export function installBridge(): () => void {
  const { api, emit } = createHostApi()
  window.WareTrack = api

  const parent = window.parent !== window ? window.parent : null
  /** The origin events are addressed to: known once a trusted parent has spoken, or when there is exactly one it could be. */
  let parentOrigin: string | null = config.embedOrigins.length === 1 ? config.embedOrigins[0] : null
  const post = (message: object) => {
    if (parent && parentOrigin) parent.postMessage({ waretrack: BRIDGE_VERSION, ...message }, parentOrigin)
  }
  const announce = <K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]) => {
    emit(event, data)
    post({ event, data })
  }

  const onMessage = (e: MessageEvent) => {
    const m = e.data
    if (!parent || e.source !== parent || !m || m.waretrack !== BRIDGE_VERSION || typeof m.method !== 'string') return
    if (!trusted(e.origin, location.origin, config.embedOrigins)) return
    parentOrigin = e.origin
    const reply = (body: object) => parent.postMessage({ waretrack: BRIDGE_VERSION, id: m.id, ...body }, e.origin)
    if (!REMOTE.has(m.method)) return reply({ ok: false, error: `unknown method: ${m.method}` })
    try {
      const fn = api[m.method as keyof HostApi] as (...args: unknown[]) => unknown
      Promise.resolve(fn(...(Array.isArray(m.params) ? m.params : []))).then(
        (result) => reply({ ok: true, result: result ?? null }),
        (error) => reply({ ok: false, error: String(error) }),
      )
    } catch (error) {
      reply({ ok: false, error: String(error) })
    }
  }
  window.addEventListener('message', onMessage)

  // Announce what a host cares about: where the view is looking and what needs attention.
  let last = useStore.getState()
  let alertKey = ''
  const unsubscribe = useStore.subscribe((state) => {
    if (state.selection !== last.selection) announce('selection', state.selection)
    if (state.activeSite !== last.activeSite || state.overview !== last.overview || state.inside !== last.inside) announce('site', { site: state.activeSite, network: state.overview, inside: state.inside })
    if (state.tick !== last.tick && state.tick % 5 === 0) {
      const alerts = computeAlerts()
      const key = alerts.map((a) => `${a.id}:${a.severity}`).join('|')
      if (key !== alertKey) {
        alertKey = key
        announce('alerts', alerts.map(describeAlert))
      }
    }
    last = state
  })

  // A same-origin parent can be greeted straight away; any other learns the view is up when it first calls.
  if (parent && !parentOrigin) {
    try {
      if (parent.location.origin === location.origin) parentOrigin = location.origin
    } catch {
      // cross-origin parent: wait for it to speak
    }
  }
  announce('ready', { version: BRIDGE_VERSION })

  return () => {
    window.removeEventListener('message', onMessage)
    unsubscribe()
    delete window.WareTrack
  }
}

declare global {
  interface Window {
    WareTrack?: HostApi
  }
}
