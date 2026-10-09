import { SITE_ORDER } from '../data/sites'
import type { EntityRef, ProductKey, SiteId } from '../types'
import { forkliftForTruck, world } from './world'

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
  | 'dock.closed'
  | 'forklift.battery'
  | 'stock.low'
  | 'site.full'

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
}

/** Thresholds, in one place so a deployment can see and change them. */
export const ALERT_RULES = {
  /** A held truck becomes critical after this many minutes at the gate. */
  heldCriticalMinutes: 10,
  /** A docked truck with work left and no forklift is reported after this long. */
  stalledMinutes: 3,
  batteryWarning: 20,
  batteryCritical: 10,
  /** Percent of capacity. */
  siteFull: 90,
}

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 }
const firstSeen = new Map<string, number>()

export function resetAlerts() {
  firstSeen.clear()
}

export function computeAlerts(): Alert[] {
  const now = world.clock
  const out: Alert[] = []
  const live = new Set<string>()

  /** `minAge` holds an alert back until its cause has lasted that many minutes. */
  const raise = (id: string, code: AlertCode, severity: (age: number) => Severity, params: Alert['params'], ref: EntityRef | null, siteId: SiteId | null, minAge = 0) => {
    live.add(id)
    let since = firstSeen.get(id)
    if (since === undefined || since > now) firstSeen.set(id, (since = now))
    const age = now - since
    if (age >= minAge) out.push({ id, code, severity: severity(age), params, ref, siteId, since })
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

  // Forget causes that have gone, so a recurrence starts its clock again.
  for (const id of firstSeen.keys()) if (!live.has(id)) firstSeen.delete(id)

  // A lost link comes before everything: while it lasts, nothing else on the list can be trusted.
  const rank = (a: Alert) => (a.code === 'link.offline' ? -1 : RANK[a.severity])
  return out.sort((a, b) => rank(a) - rank(b) || a.since - b.since || a.id.localeCompare(b.id))
}

/** How many alerts of warning level or worse a site has: the number shown on its badge. */
export const countUrgent = (alerts: Alert[], siteId?: SiteId) => alerts.filter((a) => a.severity !== 'info' && (!siteId || a.siteId === siteId)).length
