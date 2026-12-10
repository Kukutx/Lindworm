import type { Command, CommandResult, RejectReason } from '../protocol/contract'
import { findDock, findForklift, findTruck, logEvent, world } from './world'

const OK: CommandResult = { ok: true }
const no = (reason: RejectReason): CommandResult => ({ ok: false, reason })
const isId = (value: unknown): value is string => typeof value === 'string'

/**
 * Carries out an operator command on the world this code owns: the browser's
 * own world in the demo, the server's world in the reference backend. A real
 * backend would implement the same four commands against its own records.
 *
 * Asking for the state that already holds is accepted and changes nothing, and
 * a truck already sent off cannot be sent off again (`invalid_state`), so a
 * command that is sent twice does no harm.
 */
export function applyCommand(c: Command): CommandResult {
  // The shape is checked before anything is looked up: a request with a missing or wrong-typed field is malformed, not about something that is gone.
  switch (c?.type) {
    case 'dock.setClosed': {
      if (!isId(c.dockId) || typeof c.closed !== 'boolean') return no('invalid')
      const dock = findDock(c.dockId)
      if (!dock) return no('not_found')
      if (dock.closed === c.closed) return OK
      dock.closed = c.closed
      logEvent(c.closed ? 'dock.closed' : 'dock.reopened', { dock: dock.label, site: dock.siteId }, c.closed ? 'amber' : 'green', { kind: 'dock', id: dock.id })
      return OK
    }
    case 'truck.setHeld': {
      if (!isId(c.truckId) || typeof c.held !== 'boolean') return no('invalid')
      const t = findTruck(c.truckId)
      if (!t || t.phase === 'scheduled') return no('not_found')
      if (t.held === c.held) return OK
      // Only a truck that has not passed the gate can be stopped there.
      if (t.phase !== 'enroute' && t.phase !== 'gate') return no('invalid_state')
      t.held = c.held
      logEvent(c.held ? 'truck.held' : 'truck.released', { truck: t.id, site: t.siteId }, c.held ? 'amber' : 'green', { kind: 'truck', id: t.id })
      return OK
    }
    case 'truck.departNow': {
      if (!isId(c.truckId)) return no('invalid')
      const t = findTruck(c.truckId)
      if (!t || t.phase === 'scheduled') return no('not_found')
      if (t.phase !== 'working' || t.done >= t.total) return no('invalid_state')
      logEvent('truck.early', { truck: t.id, done: t.done, total: t.total }, 'blue', { kind: 'truck', id: t.id })
      t.total = t.done
      const shipment = world.shipments[t.shipmentId]
      // Only a truck we were loading finishes loading now; an inbound one was loaded at its origin.
      if (shipment && t.flow === 'outbound') shipment.loadedAt = world.clock
      return OK
    }
    case 'forklift.setResting': {
      if (!isId(c.forkliftId) || typeof c.resting !== 'boolean') return no('invalid')
      const f = findForklift(c.forkliftId)
      if (!f) return no('not_found')
      if (f.resting === c.resting) return OK
      f.resting = c.resting
      if (f.resting && f.state !== 'charging') {
        f.truckId = null
        f.carrying = null
        f.state = 'toCharger'
      }
      logEvent(c.resting ? 'forklift.rest' : 'forklift.recall', { forklift: f.id, site: f.siteId }, c.resting ? 'amber' : 'green', { kind: 'forklift', id: f.id })
      return OK
    }
    default:
      return no('invalid')
  }
}
