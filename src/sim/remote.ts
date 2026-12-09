import { CARRIERS, isCarrier, isProduct } from '../data/catalog'
import type { ForkliftState, Message, SiteState, Snapshot, TruckState } from '../protocol/contract'
import type { CarrierId, Truck } from '../types'
import { sampleLeg } from './path'
import { SECONDS_PER_SIM_MINUTE, arrivalLegs, findCharger, findDock, findForklift, siteById, world } from './world'

/**
 * Applies what a backend reports to the local world.
 *
 * The backend speaks in business state (see `protocol/contract.ts`); the world
 * also holds where everything is drawn. So an update never moves a vehicle
 * directly: it records the reported state, and the choreography in
 * `simulation.ts` drives the vehicle until the picture agrees. The exception
 * is a snapshot, where everything is simply put where it belongs.
 */

/** A new visit reported for a bay whose previous truck is still pulling away. */
const pending = new Map<string, TruckState>()
let tasks = false

export const takePending = (dockId: string) => {
  const s = pending.get(dockId)
  if (s) pending.delete(dockId)
  return s
}

/** True once the backend has told us which forklift serves which truck; until then we pick locally. */
export const tasksKnown = () => tasks

/**
 * Liveries and product artwork are built into the view, so a carrier or a
 * product it has never heard of cannot be drawn as itself. Rather than fail,
 * an unknown carrier wears the house livery and an unknown product is left
 * out of the inventory list; both are reported once on the console.
 */
const FALLBACK_CARRIER = Object.keys(CARRIERS)[0] as CarrierId
const warned = new Set<string>()
function unknown(kind: string, id: string) {
  const key = `${kind}:${id}`
  if (warned.has(key)) return
  warned.add(key)
  console.warn(`[waretrack] the backend sent ${kind} "${id}", which this build does not know`)
}

function siteFields(s: SiteState): SiteState {
  const inventory = (s.inventory ?? []).filter((item) => {
    if (isProduct(item.product)) return true
    unknown('product', String(item.product))
    return false
  })
  return { ...s, inventory }
}

function business(t: Truck, s: TruckState) {
  t.status = s.status
  t.held = s.held
  t.done = s.palletsDone
  t.total = s.palletsTotal
  t.capacity = s.capacity
  t.flow = s.flow
  if (!isCarrier(s.carrier)) unknown('carrier', String(s.carrier))
  t.carrier = isCarrier(s.carrier) ? s.carrier : FALLBACK_CARRIER
  t.driver = s.driver
  t.plate = s.plate
  t.shipmentId = s.shipment.id
  world.shipments[s.shipment.id] = { ...s.shipment, truckId: s.id }
}

/** Puts a newly reported truck into its bay's free slot. `instant` skips the drive in. */
export function seatTruck(t: Truck, s: TruckState, instant: boolean) {
  const dock = findDock(t.dockId)!
  delete world.shipments[t.shipmentId]
  t.id = s.id
  business(t, s)
  t.moved = s.palletsDone
  t.fresh = false
  t.timer = 0
  t.speed = 0
  t.legs = arrivalLegs(dock)
  t.leg = 0
  t.s = 0
  dock.truckId = t.id

  if (s.status === 'docked') {
    t.phase = 'working'
    t.x = dock.x
    t.z = dock.z
    t.heading = dock.heading
    return
  }
  if (s.status === 'docking') {
    t.phase = 'docking'
    t.leg = 1
  } else if (s.status === 'gate' && instant) {
    t.phase = 'gate'
    t.s = t.legs[0].length
  } else {
    t.phase = 'enroute'
    // start as far back along the approach as the reported ETA says it still is
    const road = t.legs[0]
    const eta = s.etaMinutes ?? (instant ? 2 : 4)
    t.s = Math.max(0, road.length - eta * SECONDS_PER_SIM_MINUTE * road.speed)
    t.speed = road.speed
  }
  const p = sampleLeg(t.legs[t.leg], t.s)
  t.x = p.x
  t.z = p.z
  t.heading = Math.atan2(p.dx, p.dz)
}

export function applyTruck(s: TruckState, instant = false) {
  const t = world.trucks.find((k) => k.dockId === s.dockId)
  if (!t) return
  if (t.phase !== 'scheduled' && t.id === s.id) {
    business(t, s)
    return
  }
  if (s.status === 'departed') {
    if (pending.get(s.dockId)?.id === s.id) pending.delete(s.dockId)
    return
  }
  if (t.phase !== 'scheduled') pending.set(s.dockId, s)
  else seatTruck(t, s, instant)
}

function applyForklift(s: ForkliftState) {
  const f = findForklift(s.id)
  if (!f) return
  f.battery = s.battery
  f.movesToday = s.movesToday
  if (s.operator) f.operator = s.operator
  f.resting = s.status === 'resting'
  f.task = s.status === 'working' ? s.truckId : null
  if (f.task) tasks = true
}

export function applyMessage(m: Message) {
  switch (m.type) {
    case 'clock':
      world.clock = m.clock
      break
    case 'truck':
      applyTruck(m.truck)
      break
    case 'dock': {
      const d = findDock(m.dock.id)
      if (d) Object.assign(d, { closed: m.dock.closed, trucksToday: m.dock.trucksToday })
      break
    }
    case 'forklift':
      applyForklift(m.forklift)
      break
    case 'charger': {
      const c = findCharger(m.charger.id)
      if (c) Object.assign(c, { sessionsToday: m.charger.sessionsToday, energyToday: m.charger.energyToday })
      break
    }
    case 'site': {
      const s = siteById(m.site.id)
      if (s) Object.assign(s, siteFields(m.site))
      break
    }
    case 'event':
      if (!world.events.some((e) => e.id === m.event.id)) {
        world.events.unshift(m.event)
        if (world.events.length > 40) world.events.length = 40
      }
      break
  }
}

/** Replaces everything the backend owns with a full snapshot, placing vehicles where they stand. */
export function applySnapshot(s: Snapshot) {
  world.clock = s.clock
  pending.clear()
  for (const key of Object.keys(world.shipments)) delete world.shipments[key]
  for (const t of world.trucks) {
    if (t.phase !== 'scheduled') world.onTruckGone?.(t.id)
    t.phase = 'scheduled'
    t.legs = []
    t.status = null
    t.timer = 0
    t.fresh = false
  }
  for (const d of world.docks) d.truckId = null
  for (const f of world.forklifts) {
    Object.assign(f, { state: 'charging', truckId: null, task: null, carrying: null, lift: 0, speed: 0, heading: 0, x: f.homeX, z: f.homeZ })
  }

  for (const site of s.sites) {
    const mine = siteById(site.id)
    if (mine) Object.assign(mine, siteFields(site))
  }
  for (const dock of s.docks) applyMessage({ type: 'dock', dock })
  for (const charger of s.chargers) applyMessage({ type: 'charger', charger })
  for (const forklift of s.forklifts) applyForklift(forklift)
  for (const truck of s.trucks) applyTruck(truck, true)

  // Forklifts already on a job start at the bay, not at their chargers.
  for (const f of world.forklifts) {
    const truck = f.task ? world.trucks.find((t) => t.id === f.task && t.phase === 'working') : undefined
    if (!truck) continue
    const dock = findDock(truck.dockId)!
    f.truckId = truck.id
    f.state = 'toPick'
    f.x = dock.doorX + Math.sin(dock.heading) * 4.4
    f.z = dock.doorZ + Math.cos(dock.heading) * 4.4
    f.heading = dock.heading + (truck.flow === 'outbound' ? Math.PI : 0)
  }
  world.events = s.events.slice(0, 40)
}
