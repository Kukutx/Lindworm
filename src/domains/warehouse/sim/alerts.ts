import { SITE_ORDER } from '../data/sites'
import type { EntityRef, ProductKey, SiteId } from '../types'
import { forkliftForTruck, onTheRoad, truckLateness, world } from './world'

/**
 * Things that need someone's attention, worked out from the state of the
 * world rather than reported by anyone: the same rules apply to the demo and
 * to a backend, and an alert clears by itself when its cause does.
 */
export type Severity = 'critical' | 'warning' | 'info'

export type AlertCode =
  | 'link.offline'
  | 'truck.held'
  | 'truck.stalled'
  | 'truck.late'
  | 'dock.closed'
  | 'forklift.battery'
  | 'stock.low'
  | 'site.full'
  /** Raised by a rule a deployment added; it carries its own wording in `text`. */
  | 'custom'

export interface Alert {
  /** Stable for as long as the cause lasts, so a list can be keyed and de-duplicated on it. */
  id: string
  code: AlertCode
  severity: Severity
  params: Record<string, string | number>
  /** What to select to look into it. */
  ref: EntityRef | null
  siteId: SiteId | null
  /** Clock time (minutes since midnight) the condition was first seen. */
  since: number
  /** Wording of a custom alert. Built-in ones are worded from their code, in the interface language. */
  text?: string
}

/** Thresholds, in one place so a deployment can see and change them. */
export const ALERT_RULES = {
  /** A held truck becomes critical after this many minutes at the gate. */
  heldCriticalMinutes: 10,
  /** A docked truck with work left and no forklift is reported after this long. */
  stalledMinutes: 3,
  /** A truck on the road is reported once it is expected this many minutes after its plan. */
  lateMinutes: 15,
  batteryWarning: 20,
  batteryCritical: 10,
  /** Percent of capacity. */
  siteFull: 90,
}

/** What a deployment's own rule reports. */
export interface CustomAlert {
  /** Stable while the cause lasts; it is prefixed, so it cannot collide with a built-in alert. */
  id: string
  severity: Severity
  text: string
  ref?: EntityRef | null
  siteId?: SiteId | null
  /** Hold it back until its cause has lasted this many minutes. */
  minAge?: number
}

/** A rule looks at the world and raises what it finds. It runs every time alerts are worked out, so keep it cheap. */
export type AlertRule = (context: { world: typeof world; raise: (alert: CustomAlert) => void }) => void

const customRules: AlertRule[] = []
/** Rules that have already been reported as failing: alerts are worked out several times a second. */
const reported = new WeakSet<AlertRule>()

/** Adds a rule beside the built-in ones. Returns the function that removes it. */
export function addAlertRule(rule: AlertRule): () => void {
  customRules.push(rule)
  return () => {
    const at = customRules.indexOf(rule)
    if (at >= 0) customRules.splice(at, 1)
  }
}

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 }
const firstSeen = new Map<string, number>()

export function resetAlerts() {
  firstSeen.clear()
}

/** When each cause that lasts was first seen, to keep and to put back with the world it belongs to. */
export const seenSince = {
  read: (): Record<string, number> => Object.fromEntries(firstSeen),
  write(since: Record<string, number>) {
    firstSeen.clear()
    for (const [id, at] of Object.entries(since)) firstSeen.set(id, at)
  },
}

export function computeAlerts(): Alert[] {
  const now = world.clock
  const out: Alert[] = []
  const live = new Set<string>()

  /** `minAge` holds an alert back until its cause has lasted that many minutes. */
  const raise = (id: string, code: AlertCode, severity: (age: number) => Severity, params: Alert['params'], ref: EntityRef | null, siteId: SiteId | null, minAge = 0, text?: string) => {
    live.add(id)
    let since = firstSeen.get(id)
    if (since === undefined || since > now) firstSeen.set(id, (since = now))
    const age = now - since
    if (age >= minAge) out.push({ id, code, severity: severity(age), params, ref, siteId, since, ...(text === undefined ? {} : { text }) })
  }

  if (world.link === 'offline') raise('link', 'link.offline', () => 'critical', {}, null, null)

  for (const t of world.trucks) {
    if (t.phase === 'scheduled') continue
    const ref: EntityRef = { kind: 'truck', id: t.id }
    if (t.held && t.phase === 'gate') {
      raise(`held:${t.id}`, 'truck.held', (age) => (age >= ALERT_RULES.heldCriticalMinutes ? 'critical' : 'warning'), { truck: t.id, site: t.siteId }, ref, t.siteId)
    }
    if (t.phase === 'working' && t.done < t.total && !forkliftForTruck(t.id)) {
      const dock = world.docks.find((d) => d.id === t.dockId)
      raise(`stalled:${t.id}`, 'truck.stalled', () => 'warning', { truck: t.id, dock: dock?.label ?? '', site: t.siteId }, ref, t.siteId, ALERT_RULES.stalledMinutes)
    }
  }

  for (const t of world.trucks) {
    // Once it is there, there is nothing left to do about it.
    if (!onTheRoad(t) || t.arrived != null) continue
    const late = truckLateness(t)
    if (late === null || late < ALERT_RULES.lateMinutes) continue
    raise(`late:${t.id}`, 'truck.late', () => 'warning', { truck: t.id, site: t.siteId, minutes: late, ...(t.delayReason ? { reason: t.delayReason } : {}) }, { kind: 'truck', id: t.id }, t.siteId)
  }

  for (const d of world.docks) {
    if (d.closed) raise(`closed:${d.id}`, 'dock.closed', () => 'info', { dock: d.label, site: d.siteId }, { kind: 'dock', id: d.id }, d.siteId)
  }

  for (const f of world.forklifts) {
    if (f.state === 'charging' || f.battery >= ALERT_RULES.batteryWarning) continue
    const critical = f.battery < ALERT_RULES.batteryCritical
    raise(`battery:${f.id}`, 'forklift.battery', () => (critical ? 'critical' : 'warning'), { forklift: f.id, site: f.siteId, battery: Math.round(f.battery) }, { kind: 'forklift', id: f.id }, f.siteId)
  }

  for (const id of SITE_ORDER) {
    const site = world.sites[id]
    const pct = Math.round((site.stock / site.capacity) * 100)
    if (pct >= ALERT_RULES.siteFull) raise(`full:${id}`, 'site.full', () => 'warning', { site: id, pct }, { kind: 'site', id }, id)
    for (const item of site.inventory) {
      if (item.status === 'Low Stock') raise(`low:${id}:${item.product}`, 'stock.low', () => 'warning', { product: item.product as ProductKey, site: id, units: item.units }, { kind: 'site', id }, id)
    }
  }

  // A deployment's own rules. One that throws is skipped, so it cannot take the built-in alerts down with it.
  for (const rule of customRules) {
    try {
      rule({
        world,
        raise: (a) => {
          if (!a || typeof a.id !== 'string' || typeof a.text !== 'string') return
          const severity: Severity = a.severity === 'critical' || a.severity === 'warning' ? a.severity : 'info'
          raise(`custom:${a.id}`, 'custom', () => severity, {}, a.ref ?? null, a.siteId ?? null, a.minAge ?? 0, a.text)
        },
      })
    } catch (error) {
      if (!reported.has(rule)) console.error('[waretrack] an alert rule failed and is being skipped', error)
      reported.add(rule)
    }
  }

  // Forget causes that have gone, so a recurrence starts its clock again.
  for (const id of firstSeen.keys()) if (!live.has(id)) firstSeen.delete(id)

  // A lost link comes before everything: while it lasts, nothing else on the list can be trusted.
  const rank = (a: Alert) => (a.code === 'link.offline' ? -1 : RANK[a.severity])
  return out.sort((a, b) => rank(a) - rank(b) || a.since - b.since || a.id.localeCompare(b.id))
}

/** How many alerts of warning level or worse a site has: the number shown on its badge. */
export const countUrgent = (alerts: Alert[], siteId?: SiteId) => alerts.filter((a) => a.severity !== 'info' && (!siteId || a.siteId === siteId)).length
