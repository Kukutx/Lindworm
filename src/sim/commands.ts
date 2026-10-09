import type { Command } from '../protocol/contract'
import { findDock, findForklift, findTruck, logEvent, world } from './world'

/**
 * Carries out an operator command on the world this code owns: the browser's
 * own world in the demo, the server's world in the reference backend. A real
 * backend would implement the same four commands against its own records.
 */
export function applyCommand(c: Command) {
  switch (c.type) {
    case 'dock.setClosed': {
      const dock = findDock(c.dockId)
      if (!dock || dock.closed === c.closed) return
      dock.closed = c.closed
      logEvent(c.closed ? 'dock.closed' : 'dock.reopened', { dock: dock.label, site: dock.siteId }, c.closed ? 'amber' : 'green', { kind: 'dock', id: dock.id })
      return
    }
    case 'truck.setHeld': {
      const t = findTruck(c.truckId)
      if (!t || (t.phase !== 'enroute' && t.phase !== 'gate') || t.held === c.held) return
      t.held = c.held
      logEvent(c.held ? 'truck.held' : 'truck.released', { truck: t.id, site: t.siteId }, c.held ? 'amber' : 'green', { kind: 'truck', id: t.id })
      return
    }
    case 'truck.departNow': {
      const t = findTruck(c.truckId)
      if (!t || t.phase !== 'working' || t.done >= t.total) return
      logEvent('truck.early', { truck: t.id, done: t.done, total: t.total }, 'blue', { kind: 'truck', id: t.id })
      t.total = t.done
      const shipment = world.shipments[t.shipmentId]
      // Only a truck we were loading finishes loading now; an inbound one was loaded at its origin.
      if (shipment && t.flow === 'outbound') shipment.loadedAt = world.clock
      return
    }
    case 'forklift.setResting': {
      const f = findForklift(c.forkliftId)
      if (!f || f.resting === c.resting) return
      f.resting = c.resting
      if (f.resting && f.state !== 'charging') {
        f.truckId = null
        f.carrying = null
        f.state = 'toCharger'
      }
      logEvent(c.resting ? 'forklift.rest' : 'forklift.recall', { forklift: f.id, site: f.siteId }, c.resting ? 'amber' : 'green', { kind: 'forklift', id: f.id })
      return
    }
  }
}
