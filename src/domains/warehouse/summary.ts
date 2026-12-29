import type { Alert } from '../../domain'
import type { WarehouseState } from '../../embed/api'
import { CARRIERS } from './data/catalog'
import { SITE_ORDER } from './data/sites'
import { siteStats, truckMinutesLeft } from './sim/view'
import { truckLateness as late, world } from './sim/world'

/** The yard in `getState()`: what to hand a language model that has been asked "which bay is free?". */
export function summary(alerts: readonly Alert[]): WarehouseState & Record<string, unknown> {
  return {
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
        // What the interface shows as "Truck bays … in use": a bay with a truck docked or reversing in.
        docksInUse: st.docked,
        docksTotal: st.docks.length,
        trucksOnSite: st.docked,
        trucksInbound: st.onTheWay,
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
        // Only where it is known: a guess is not for a program to act on.
        ...(late(t) === null ? {} : { minutesLate: late(t)! }),
        ...(t.delayReason ? { delayReason: t.delayReason } : {}),
      })),
    forklifts: world.forklifts.map((f) => ({ id: f.id, site: f.siteId, status: f.state, battery: Math.round(f.battery), truck: f.truckId, resting: f.resting })),
  }
}
