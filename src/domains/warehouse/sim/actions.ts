import { has } from '../../../app/config'
import type { Command, CommandResult } from '../protocol/contract'
import { worldSource } from './source'
import { findDock, findForklift, findTruck } from './world'

/**
 * What the operations manager can do from the detail cards. Each one is sent
 * to whoever owns the world — the local simulation in the demo, the backend
 * when connected — and shows up on screen once that owner has acted on it.
 * Each resolves with whether the owner accepted it.
 */
const GONE: Promise<CommandResult> = Promise.resolve({ ok: false, reason: 'not_found' })
const DENIED: Promise<CommandResult> = Promise.resolve({ ok: false, reason: 'forbidden' })

/**
 * The one way an operator command leaves the view, whether it came from a
 * button, a host page or an assistant. A view set up read-only sends nothing.
 */
export const send = (command: Command): Promise<CommandResult> => (has('actions') ? worldSource().command(command) : DENIED)

/** Closes a bay to new arrivals (a truck already assigned still finishes), or reopens it. */
export function toggleBay(dockId: string) {
  const dock = findDock(dockId)
  return dock ? send({ type: 'dock.setClosed', dockId, closed: !dock.closed }) : GONE
}

/** Holds an inbound truck at the gate until released. */
export function toggleHold(truckId: string) {
  const t = findTruck(truckId)
  return t ? send({ type: 'truck.setHeld', truckId, held: !t.held }) : GONE
}

/** Sends a part-worked truck on its way with what it has. */
export function departNow(truckId: string) {
  return send({ type: 'truck.departNow', truckId })
}

/** Pulls a forklift off its job to recharge, or puts a rested one back on call. */
export function toggleRest(forkliftId: string) {
  const f = findForklift(forkliftId)
  return f ? send({ type: 'forklift.setResting', forkliftId, resting: !f.resting }) : GONE
}
