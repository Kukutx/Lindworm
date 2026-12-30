import { sendCommand } from '../app/command'
import { config, has } from '../app/config'
import { startupState } from '../app/startup'
import { domain, hasPlace, type Alert } from '../domain'
import { isLang } from '../i18n'
import { fmtClock } from '../i18n/format'
import { busiest, countsBusy } from '../store/busy'
import { floorShown, useStore } from '../store/useStore'
import { seek, startReplay, stopReplay } from '../store/replay'
import type { BridgeEvents, HostApi, StateSummary, ViewSummary } from './api'
import { callTool, tools } from './tools'

/**
 * The view as a component of something larger.
 *
 * A host — an ERP screen, a CRM side panel, an AI assistant — talks to the
 * view through one small API. In the same page it is `window.Lindworm`; from
 * outside an iframe it is the same calls over postMessage:
 *
 *   → { lindworm: 1, id: 7, method: 'select', params: [{ kind: 'truck', id: 'TRK-2148' }] }
 *   ← { lindworm: 1, id: 7, ok: true, result: null }
 *   ← { lindworm: 1, event: 'selection', data: { kind: 'truck', id: 'TRK-2148' } }
 *
 * `getState()` returns a compact, self-describing summary of the yard — the
 * thing to hand a language model that has been asked "which bay is free?" —
 * and the other methods are what it can then do about it.
 */
export const BRIDGE_VERSION = 1

export type { BridgeEvents, HostApi, StateSummary } from './api'

const describeAlert = (a: Alert): StateSummary['alerts'][number] => ({ id: a.id, code: a.code, severity: a.severity, text: a.text, ref: a.ref, since: fmtClock(a.since), ...(a.affects?.length ? { affects: a.affects.map(({ ref, text }) => ({ ref, text })) } : {}) })

export function summarise(): StateSummary {
  const s = useStore.getState()
  const { id, runtime, places, place, summary, alerts: alertsNow } = domain()
  const alerts = alertsNow()
  const view: ViewSummary = {
    version: BRIDGE_VERSION,
    domain: id,
    clock: fmtClock(runtime.clock()),
    clockMinutes: Math.round(runtime.clock() * 10) / 10,
    source: runtime.live() ? 'live' : runtime.still?.() ? 'static' : 'demo',
    startup: { ...startupState, skipped: [...startupState.skipped] },
    link: runtime.link(),
    replaying: s.replay && { clock: fmtClock(s.replay.at), from: fmtClock(s.replay.from), to: fmtClock(s.replay.to) },
    language: s.lang,
    theme: s.theme,
    view: { site: s.activeSite, network: s.overview, inside: s.inside, ...(domain().storeys?.of(s.activeSite).length ? { floor: floorShown(s.activeSite) } : {}), ...(domain().hides ? { hidden: s.hidden } : {}), selection: s.selection, graphics: s.graphics },
    sites: places.map((site) => ({ id: site, name: place(site).name, kind: place(site).kind, alerts: alerts.filter((a) => a.siteId === site && a.severity !== 'info').length })),
    alerts: alerts.map(describeAlert),
  }
  // The domain's own part, over the shell's where it says more (its sites' figures). Typed as the warehouse's, which
  // is what a deployment shows unless it says otherwise; a host of another one names its own (`HostApi<…>`).
  return { ...view, ...summary(alerts) } as unknown as StateSummary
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
      if (!ref || typeof ref.kind !== 'string' || typeof ref.id !== 'string') return false
      // One on its way is there the next time it is asked for.
      if (!domain().exists(ref)) {
        domain().coming?.(ref)
        return false
      }
      store().select({ kind: ref.kind, id: ref.id })
      return true
    },
    goToSite(id) {
      if (!hasPlace(id)) return false
      store().goToSite(id)
      return true
    },
    showNetwork: () => store().goOverview(),
    setLanguage(lang) {
      if (isLang(lang)) store().setLang(lang)
    },
    setTheme(theme) {
      if (theme === 'light' || theme === 'dark') store().setTheme(theme)
    },
    setLens(lens) {
      if (lens === 'perspective' || lens === 'isometric') store().setProjection(lens)
    },
    enterSite(id) {
      if (!hasPlace(id) || !has('interior') || !domain().interior?.has(id)) return false
      store().enterSite(id)
      return true
    },
    exitSite: () => store().exitSite(),
    showFloor(id, floor) {
      if (!hasPlace(id) || (floor !== null && !domain().storeys?.of(id).some((f) => f.id === floor)) || !domain().storeys?.of(id).length) return false
      store().showFloor(id, floor)
      return true
    },
    hide(kinds) {
      if (!Array.isArray(kinds) || !kinds.every((kind) => domain().hides?.includes(kind))) return false
      store().hide(kinds)
      return true
    },
    setTour: (on) => store().setTour(!!on),
    startReplay(minutesAgo) {
      if (minutesAgo === undefined) return startReplay()
      if (typeof minutesAgo !== 'number' || !Number.isFinite(minutesAgo)) return false
      if (!startReplay()) return false
      const { to } = store().replay!
      return seek(to - minutesAgo)
    },
    stopReplay,
    levers(site = null) {
      if (site !== null && !hasPlace(site)) return []
      return (has('whatIf') ? domain().projector?.levers(site) : undefined)?.map((l) => ({ key: l.key, label: l.label(), min: l.min, max: l.max, step: l.step, now: l.now })) ?? []
    },
    async project(request) {
      const { projector } = domain()
      if (!projector || !has('whatIf')) throw new Error('this view has no projection')
      const site = request?.site ?? null
      if (site !== null && !hasPlace(site)) throw new Error(`unknown site: ${String(site)}`)
      const most = Math.max(...projector.horizons)
      const minutes = Number(request?.minutes)
      if (!(minutes > 0 && minutes <= most)) throw new Error(`minutes: more than 0, at most ${most}`)
      const known = new Map(projector.levers(site).map((l) => [l.key, l]))
      const levers: Record<string, number> = {}
      for (const [key, value] of Object.entries(request.levers ?? {})) {
        const lever = known.get(key)
        if (!lever) throw new Error(`unknown lever: ${key}`)
        if (typeof value !== 'number' || !(value >= lever.min && value <= lever.max)) throw new Error(`${key}: ${lever.min} to ${lever.max}`)
        if (value !== lever.now) levers[key] = value
      }
      const { minutes: at, series } = await projector.run({ site, minutes, levers })
      return { basis: projector.basis(), minutes: at, series: series.map(({ key, label, unit, baseline, scenario }) => ({ key, label, ...(unit ? { unit } : {}), baseline, scenario })) }
    },
    async busiest({ what = 'passes', kind = null, site = null } = {}) {
      if (!countsBusy()) throw new Error('this view does not count where it has been busy')
      if (what !== 'passes' && what !== 'minutes') throw new Error(`unknown measure: ${String(what)}`)
      if (site !== null && !hasPlace(site)) throw new Error(`unknown site: ${String(site)}`)
      if (kind !== null && !Object.hasOwn(domain().kinds, kind)) throw new Error(`unknown kind: ${String(kind)}`)
      const found = await busiest(what, kind, site)
      const round = (n: number) => Math.round(n * 10) / 10
      return found && { from: fmtClock(found.from), to: fmtClock(found.to), what, kinds: found.kinds, spots: found.spots.map(({ value, place, near, x, z }) => ({ value: round(value), site: place, near: near && { ...near, name: domain().labelOf(near)?.[0] ?? near.id }, x: round(x), z: round(z) })) }
    },
    command: sendCommand,
    // A read-only view does not offer what it would only refuse.
    tools: () => (has('actions') ? tools() : tools().filter((tool) => tool.effect !== 'operation')),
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

let host: ReturnType<typeof createHostApi> | undefined
const theHost = () => (host ??= createHostApi())

/** The page's one host API, for the parts of it a deployment adds (`app/sections.ts`): what they listen to is announced to them too. */
export const hostApi = () => theHost().api

/** Methods a framing page may call. `on` is replaced by events posted to the parent. */
const REMOTE: ReadonlySet<string> = new Set(['getState', 'select', 'goToSite', 'showNetwork', 'setLanguage', 'setTheme', 'setLens', 'enterSite', 'exitSite', 'showFloor', 'hide', 'setTour', 'startReplay', 'stopReplay', 'levers', 'project', 'busiest', 'command', 'tools', 'callTool'])

/** True for the page's own origin and for the origins the build was told to trust. */
export const trusted = (origin: string, own: string, allowed: readonly string[]) => origin === own || allowed.includes(origin)

/**
 * Installs the API on `window.Lindworm`, starts announcing changes, and —
 * when the view is framed by a trusted page — answers its messages.
 * Returns the function that takes it all down again.
 */
export function installBridge(): () => void {
  const { api, emit } = theHost()
  window.Lindworm = api

  const parent = window.parent !== window ? window.parent : null
  /** The origin events are addressed to: known once a trusted parent has spoken, or when there is exactly one it could be. */
  let parentOrigin: string | null = config.embedOrigins.length === 1 ? config.embedOrigins[0] : null
  const post = (message: object) => {
    if (parent && parentOrigin) parent.postMessage({ lindworm: BRIDGE_VERSION, ...message }, parentOrigin)
  }
  const announce = <K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]) => {
    emit(event, data)
    post({ event, data })
  }

  const onMessage = (e: MessageEvent) => {
    const m = e.data
    if (!parent || e.source !== parent || !m || m.lindworm !== BRIDGE_VERSION || typeof m.method !== 'string') return
    if (!trusted(e.origin, location.origin, config.embedOrigins)) return
    parentOrigin = e.origin
    const reply = (body: object) => parent.postMessage({ lindworm: BRIDGE_VERSION, id: m.id, ...body }, e.origin)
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
      const alerts = domain().alerts()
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
    delete window.Lindworm
  }
}

declare global {
  interface Window {
    Lindworm?: HostApi
  }
}
