import { CARRIERS, isCarrier, isProduct } from '../data/catalog'
import type { ForkliftState, Message, Position, SiteState, Snapshot, TruckState } from '../protocol/contract'
import type { CarrierId, Fix, SiteId, Truck } from '../types'
import { nearestOn, sampleLeg } from './path'
import { UNPLANNED, arrivalLegs, clockwork, departureLegs, findCharger, findDock, findForklift, secondsPerMinute, siteById, toWorld, world } from './world'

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

/** A reported position as the world has it; null for none, or for one that says nothing. */
function fixOf(siteId: SiteId, p: Position | undefined): Fix | null {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null
  const [x, z] = toWorld(siteId, [p.x, p.z])
  return { x, z, heading: Number.isFinite(p.heading) ? (p.heading! * Math.PI) / 180 : null }
}

/** How far along its way in a truck is that is reported by its position: what is left of it is told from there. */
function locate(t: Truck) {
  let best = Infinity
  t.legs.forEach((leg, i) => {
    const at = nearestOn(leg, t.fix!.x, t.fix!.z)
    if (at.distance >= best) return
    best = at.distance
    t.leg = i
    t.s = at.s
  })
}

const minuteOf = (at: number | undefined) => (Number.isFinite(at) ? at! : null)

function business(t: Truck, s: TruckState) {
  t.status = s.status
  t.due = s.etaMinutes !== undefined && (s.status === 'enroute' || s.status === 'docked') ? world.clock + s.etaMinutes : null
  t.planned = minuteOf(s.plannedAt)
  t.arrived = minuteOf(s.arrivedAt)
  t.delayReason = (typeof s.delayReason === 'string' && s.delayReason.trim()) || null
  const known = t.fix !== null
  t.fix = s.status === 'departed' ? null : fixOf(t.siteId, s.position)
  if (known && s.status === 'departed') {
    // Seen driving off already: on along the way out from where it is, not back on its bay first.
    const dock = findDock(t.dockId)!
    t.phase = 'departing'
    t.legs = departureLegs(dock)
    t.leg = 0
    t.s = nearestOn(t.legs[0], t.x, t.z).s
    if (dock.truckId === t.id) dock.truckId = null
  } else if (t.fix) locate(t)
  // No longer known where it is, on the way in: on from the point of its way it had got to.
  else if (known && t.legs.length) t.leg = t.phase === 'docking' ? Math.max(1, t.leg) : 0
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
  t.legs = arrivalLegs(dock)
  business(t, s)
  t.moved = s.palletsDone
  t.fresh = false
  t.timer = 0
  t.speed = 0
  dock.truckId = t.id
  if (t.fix) {
    // Where it is said to be, whatever it is doing.
    t.phase = 'enroute'
    t.x = t.fix.x
    t.z = t.fix.z
    t.heading = t.fix.heading ?? dock.heading
    return
  }
  t.leg = 0
  t.s = 0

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
    const eta = s.etaMinutes === undefined ? (instant ? 10 : 20) : s.etaMinutes * secondsPerMinute()
    t.s = Math.max(0, road.length - eta * road.speed)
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
  const known = f.fix !== null
  f.fix = fixOf(f.siteId, s.position)
  // The first time, it is there; from then on it moves there.
  if (f.fix && !known) Object.assign(f, { x: f.fix.x, z: f.fix.z, heading: f.fix.heading ?? f.heading })
}

/** The backend's clock when it was last taken to measure its pace by, and when that was here, in seconds. */
let anchor: { clock: number; at: number } | null = null

/**
 * Takes the backend's clock, and learns its pace from how far it has gone since: a real one's minute takes sixty
 * seconds, a simulated one's may take five. Measured over at least a few seconds, and again every half a minute.
 */
export function takeClock(clock: number, at = performance.now() / 1000) {
  world.clock = clock
  const [seconds, minutes] = anchor ? [at - anchor.at, clock - anchor.clock] : [0, 0]
  if (anchor && minutes > 0 && minutes < 720 && seconds >= 3) clockwork.pace = Math.min(4, minutes / seconds)
  if (!anchor || minutes < 0 || minutes >= 720 || seconds > 30) anchor = { clock, at }
}

export function applyMessage(m: Message) {
  switch (m.type) {
    case 'clock':
      takeClock(m.clock)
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
  // The time away says nothing of the pace.
  anchor = null
  takeClock(s.clock)
  pending.clear()
  for (const key of Object.keys(world.shipments)) delete world.shipments[key]
  for (const t of world.trucks) {
    if (t.phase !== 'scheduled') world.onTruckGone?.(t.id)
    t.phase = 'scheduled'
    t.legs = []
    t.status = null
    t.timer = 0
    t.fresh = false
    t.fix = null
    t.due = null
    Object.assign(t, UNPLANNED)
  }
  for (const d of world.docks) d.truckId = null
  for (const f of world.forklifts) {
    Object.assign(f, { state: 'charging', truckId: null, task: null, fix: null, carrying: null, lift: 0, speed: 0, heading: 0, x: f.homeX, z: f.homeZ })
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
    if (!truck || f.fix) continue
    const dock = findDock(truck.dockId)!
    f.truckId = truck.id
    f.state = 'toPick'
    f.x = dock.doorX + Math.sin(dock.heading) * 4.4
    f.z = dock.doorZ + Math.cos(dock.heading) * 4.4
    f.heading = dock.heading + (truck.flow === 'outbound' ? Math.PI : 0)
  }
  world.events = s.events.slice(0, 40)
}
