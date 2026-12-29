import { PRODUCTS } from '../data/catalog'
import { LAYOUTS, SITES, TRUCK } from '../data/sites'
import type { Dock, Fix, Forklift, PalletLook, Truck } from '../types'
import { angDiff, approach, sampleLeg } from './path'
import { seatTruck, takePending, tasksKnown } from './remote'
import {
  SECONDS_PER_SIM_MINUTE,
  arrivalLegs,
  bookSlot,
  clockwork,
  departureLegs,
  findCharger,
  findDock,
  forkliftForTruck,
  isCharged,
  logEvent,
  minutesToGate,
  pick,
  rand,
  randInt,
  rollIdentity,
  secondsPerMinute,
  world,
} from './world'

/**
 * Moves the world on by one tick.
 *
 * There are two jobs in here. *Choreography* — driving trucks along their
 * routes, shuttling forklifts, raising forks — always runs. *Decisions* — when
 * a truck turns up, when it may leave the gate, when a pallet counts as done —
 * are made here only while `world.authority` is `local`. Under `remote` they
 * come from the backend (`remote.ts` records them) and the choreography simply
 * plays until the picture matches, hurrying when it has fallen behind.
 */

const ACCEL = 2.4
const BRAKE = 3.2
/** How much faster things move while catching up with a backend that is ahead. */
const HURRY = 2.3

const remote = () => world.authority === 'remote'

/** How fast the demo's work comes in and is done, as a share of what it was set up with: a what-if changes them (`project.ts`). */
export const pace = { arrivals: 1, handling: 1 }

/* ---------------------------------------------------------------- */
/*  Trucks                                                            */
/* ---------------------------------------------------------------- */
const PHASE_RANK = { scheduled: -1, enroute: 0, gate: 1, docking: 2, working: 3, departing: 4 } as const
const STATUS_RANK = { enroute: 0, gate: 1, docking: 2, docked: 3, departed: 4 } as const

/** How far the reported status has got, on the same scale as the animation phases. */
const reported = (t: Truck) => (t.status ? STATUS_RANK[t.status] : -1)

/**
 * Whether a truck on its way is early: it would be at the gate well before the backend says it will. It then waits
 * where it is (out on the road, beyond the city's edge, if it has yet to appear) rather than at the gate, unannounced.
 */
function early(t: Truck) {
  if (t.due === null) return false
  const minute = secondsPerMinute()
  return (t.due - world.clock) * minute - (t.legs[0].length - t.s) / t.legs[0].speed > minute * 1.5
}

/** How quickly a vehicle closes on where it was last reported, per second: a report a second is drawn as steady driving. */
const CLOSING = 2.2

/** Draws a vehicle where it is reported to be, gliding there from where it was last. */
function glide(v: { x: number; z: number; heading: number; speed: number; fix: Fix | null }, dt: number) {
  const { x, z, heading } = v.fix!
  const [dx, dz] = [x - v.x, z - v.z]
  const left = Math.hypot(dx, dz)
  const k = 1 - Math.exp(-CLOSING * dt)
  v.x += dx * k
  v.z += dz * k
  v.speed = left < 0.05 ? 0 : (left * k) / dt
  // Without a heading, the way it is moving, once it has moved enough to tell.
  const want = heading ?? (left > 0.6 ? Math.atan2(dx, dz) : v.heading)
  v.heading += angDiff(want, v.heading) * Math.min(1, dt * 4)
}

const PHASE_OF = { enroute: 'enroute', gate: 'gate', docking: 'docking', docked: 'working', departed: 'departing' } as const

/** Moves a truck along its current leg. Returns true when the leg is finished. */
function advance(t: Truck, dt: number, stopAtEnd: boolean): boolean {
  const leg = t.legs[t.leg]
  const remaining = leg.length - t.s
  let target = leg.speed
  // Ease off through the yard: the final stretch of the road leg and all of
  // the last metres before a stop are taken slowly.
  if (stopAtEnd) target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, remaining)) + 0.2)
  t.speed = approach(t.speed, target, (t.speed < target ? ACCEL : BRAKE * 1.6) * dt)
  t.s = Math.min(leg.length, t.s + t.speed * dt)
  const p = sampleLeg(leg, t.s)
  t.x = p.x
  t.z = p.z
  const want = leg.reverse ? Math.atan2(-p.dx, -p.dz) : Math.atan2(p.dx, p.dz)
  t.heading += angDiff(want, t.heading) * Math.min(1, dt * 7)
  if (remaining <= 0.02) {
    t.speed = 0
    return true
  }
  return false
}

function beginDeparture(t: Truck, dock: Dock) {
  t.phase = 'departing'
  t.legs = departureLegs(dock)
  t.leg = 0
  t.s = 0
  dock.truckId = null
}

function stepTruck(t: Truck, dtRaw: number) {
  const dock = findDock(t.dockId)!
  const follow = remote()
  if (follow && t.fix && t.status && t.status !== 'departed' && t.phase !== 'scheduled') {
    // Where it is, is known, and so is what it is doing: nothing is left to act out.
    t.phase = PHASE_OF[t.status]
    t.moved = t.done
    if (dtRaw > 0) glide(t, dtRaw)
    return
  }
  // behind what the backend has reported: catch up briskly
  const dt = follow && reported(t) > PHASE_RANK[t.phase] ? dtRaw * HURRY : dtRaw

  switch (t.phase) {
    case 'scheduled': {
      if (follow) {
        const next = takePending(dock.id)
        if (next) seatTruck(t, next, false)
        break
      }
      // a closed bay takes no new bookings
      if (dock.closed) break
      t.timer -= dt * pace.arrivals
      if (t.timer > 0) break
      if (t.fresh) rollIdentity(t)
      t.legs = arrivalLegs(dock)
      t.leg = 0
      t.s = 0
      t.speed = t.legs[0].speed
      const p = sampleLeg(t.legs[0], 0)
      t.x = p.x
      t.z = p.z
      t.heading = Math.atan2(p.dx, p.dz)
      t.phase = 'enroute'
      dock.truckId = t.id
      t.arrived = null
      bookSlot(t, world.clock + minutesToGate(t))
      logEvent('truck.inbound', { truck: t.id, carrier: t.carrier, site: t.siteId, dock: dock.label }, 'blue', { kind: 'truck', id: t.id })
      break
    }
    case 'enroute':
      if (follow && reported(t) === STATUS_RANK.enroute && early(t)) {
        t.speed = approach(t.speed, 0, BRAKE * dt)
        break
      }
      if (advance(t, dt, true)) {
        t.phase = 'gate'
        t.timer = 2.4
        if (!follow) {
          t.arrived = world.clock
          logEvent('truck.gate', { truck: t.id, site: t.siteId }, 'blue', { kind: 'truck', id: t.id })
        }
      }
      break
    case 'gate':
      if (follow) {
        // wait for the backend to send it on to the bay
        if (reported(t) < STATUS_RANK.docking) break
      } else {
        if (t.held) break
        t.timer -= dt
        if (t.timer > 0) break
      }
      t.phase = 'docking'
      t.leg = 1
      t.s = 0
      break
    case 'docking':
      if (advance(t, dt, true)) {
        if (t.leg === 1) {
          t.leg = 2
          t.s = 0
        } else {
          t.phase = 'working'
          t.x = dock.x
          t.z = dock.z
          t.heading = dock.heading
          t.timer = 0
          if (!follow) {
            dock.trucksToday++
            logEvent('truck.docked', { truck: t.id, dock: dock.label, site: t.siteId }, 'green', { kind: 'truck', id: t.id })
          }
        }
      }
      break
    case 'working':
      if (follow) {
        if (t.status === 'departed') beginDeparture(t, dock)
        break
      }
      if (t.done >= t.total) {
        t.timer += dt
        if (t.timer > 4) {
          beginDeparture(t, dock)
          const site = world.sites[t.siteId]
          if (t.flow === 'outbound') site.outboundToday++
          logEvent('truck.left', { truck: t.id, dock: dock.label, site: t.siteId, done: t.done, flow: t.flow }, 'blue', { kind: 'dock', id: dock.id })
        }
      }
      break
    case 'departing':
      if (advance(t, dt, false)) {
        world.onTruckGone?.(t.id)
        t.phase = 'scheduled'
        t.legs = []
        t.status = null
        if (!follow) {
          t.timer = randInt(14, 38)
          t.fresh = true
        }
      }
      break
  }
}

/* ---------------------------------------------------------------- */
/*  Forklifts                                                         */
/* ---------------------------------------------------------------- */
const FORK_SPEED = 1.75
const TURN = 1.9

/** Steers toward a point; returns true on arrival. */
function driveTo(f: Forklift, tx: number, tz: number, dt: number): boolean {
  const dx = tx - f.x
  const dz = tz - f.z
  const d = Math.hypot(dx, dz)
  if (d < 0.08) {
    f.speed = 0
    f.x = tx
    f.z = tz
    return true
  }
  const want = Math.atan2(dx, dz)
  const err = angDiff(want, f.heading)
  if (d < 0.7) {
    // Final nudge: slide the last few centimetres without re-aiming.
    const step = Math.min(d, Math.max(0.5, f.speed) * dt)
    f.x += (dx / d) * step
    f.z += (dz / d) * step
    f.speed = approach(f.speed, 0.5, 5 * dt)
    return false
  }
  f.heading += Math.max(-TURN * dt, Math.min(TURN * dt, err))
  const aligned = Math.abs(err) < 0.3
  const target = aligned ? Math.min(FORK_SPEED, 0.5 + d * 1.2) : 0
  f.speed = approach(f.speed, target, 3 * dt)
  f.x += Math.sin(f.heading) * f.speed * dt
  f.z += Math.cos(f.heading) * f.speed * dt
  return false
}

function faceTo(f: Forklift, heading: number, dt: number): boolean {
  const err = angDiff(heading, f.heading)
  if (Math.abs(err) < 0.02) {
    f.heading = heading
    return true
  }
  f.heading += Math.max(-TURN * dt, Math.min(TURN * dt, err))
  return false
}

const lookFor = (t: Truck): PalletLook => PRODUCTS[pick(world.sites[t.siteId].inventory).product].look

function stepForklift(f: Forklift, dtRaw: number) {
  const follow = remote()
  if (follow && f.fix) {
    f.truckId = f.task
    f.state = f.task ? 'toPick' : 'charging'
    f.carrying = null
    f.lift = approach(f.lift, 0, dtRaw)
    if (dtRaw > 0) glide(f, dtRaw)
    return
  }
  const truck = f.truckId ? world.trucks.find((t) => t.id === f.truckId && t.phase === 'working') : undefined
  const working = f.state !== 'charging' && f.state !== 'toCharger'
  // Under a backend, a forklift stays on a truck only while it is assigned to it.
  const reassigned = follow && tasksKnown() && !f.carrying && f.task !== f.truckId
  if (working && (!truck || reassigned)) {
    // The truck left, or the job was taken away: drop everything and head home.
    f.truckId = null
    f.carrying = null
    f.state = 'toCharger'
  }

  if (f.state === 'charging') {
    f.lift = approach(f.lift, 0, dtRaw)
    if (follow) return
    f.battery = Math.min(100, f.battery + 0.42 * dtRaw)
    if (f.resting && isCharged(f)) f.resting = false
    const charger = findCharger(f.chargerId)
    if (charger && f.battery < 100) charger.energyToday += 0.012 * dtRaw
    return
  }
  if (!follow) f.battery = Math.max(18, f.battery - 0.085 * dtRaw)

  // two or more pallets behind the reported count: work faster until level
  const dt = follow && truck && truck.done - truck.moved >= 2 ? dtRaw * 1.7 : follow ? dtRaw : dtRaw * pace.handling

  if (f.state === 'toCharger') {
    f.lift = approach(f.lift, 0, dt)
    // Step out to the service aisle in front of the building, run along it,
    // then turn in to the charger — never a straight line through a wall.
    const aisle = SITES[f.siteId].origin[1] + LAYOUTS[f.siteId].zf + 4.4
    const far = Math.abs(f.x - f.homeX) > 1.2
    let done = false
    if (far && f.z < aisle - 0.9) driveTo(f, f.x + (f.x > f.homeX ? 1.5 : -1.5), aisle, dt)
    else if (far) driveTo(f, f.homeX, aisle, dt)
    else done = driveTo(f, f.homeX, f.homeZ, dt)
    if (done && faceTo(f, 0, dt)) {
      f.state = 'charging'
      const charger = findCharger(f.chargerId)
      if (charger && !follow) charger.sessionsToday++
    }
    return
  }
  if (!truck) return

  const dock = findDock(truck.dockId)!
  // n points out of the door, along the parked truck's nose.
  const nx = Math.sin(dock.heading)
  const nz = Math.cos(dock.heading)
  const door = { x: dock.doorX + nx * 2.25, z: dock.doorZ + nz * 2.25, h: dock.heading + Math.PI }
  const rear = { x: dock.x - nx * (TRUCK.rear + 2.0), z: dock.z - nz * (TRUCK.rear + 2.0), h: dock.heading }
  const from = truck.flow === 'outbound' ? door : rear
  const to = truck.flow === 'outbound' ? rear : door

  switch (f.state) {
    case 'toWork':
      // Travel down the service aisle, then join the shuttle loop.
      if (dock.heading !== 0 && f.x < dock.doorX + 2) {
        // side dock: round the corner of the building first
        driveTo(f, dock.doorX + 4.4, SITES[f.siteId].origin[1] + LAYOUTS[f.siteId].zf + 4.4, dt)
      } else if (driveTo(f, dock.doorX + nx * 4.4, dock.doorZ + nz * 4.4, dt)) f.state = 'toPick'
      break
    case 'toPick':
      f.lift = approach(f.lift, 0, dt * 1.4)
      // nothing more has been reported done yet: stand by
      if (follow && truck.moved >= truck.done) {
        f.speed = 0
        break
      }
      if (driveTo(f, from.x, from.z, dt) && faceTo(f, from.h, dt)) {
        f.state = 'pick'
        f.timer = 2
      }
      break
    case 'pick':
      f.timer -= dt
      if (f.timer < 1.3 && !f.carrying) f.carrying = lookFor(truck)
      if (f.carrying) f.lift = approach(f.lift, 1, dt * 1.1)
      if (f.timer <= 0) f.state = 'back'
      break
    case 'back': {
      // Reverse clear of the door or the trailer before turning around.
      const p = f.carrying ? from : to
      const bx = p.x - Math.sin(p.h) * 1.3
      const bz = p.z - Math.cos(p.h) * 1.3
      const d = Math.hypot(bx - f.x, bz - f.z)
      const step = Math.min(d, 1.1 * dt)
      if (d > 1e-4) {
        f.x += ((bx - f.x) / d) * step
        f.z += ((bz - f.z) / d) * step
      }
      f.speed = 1.1
      if (d < 0.03) f.state = f.carrying ? 'toDrop' : 'toPick'
      break
    }
    case 'toDrop':
      if (driveTo(f, to.x, to.z, dt) && faceTo(f, to.h, dt)) {
        f.state = 'drop'
        f.timer = 2
      }
      break
    case 'drop':
      f.timer -= dt
      f.lift = approach(f.lift, 0, dt * 1.1)
      if (f.timer < 0.8 && f.carrying) {
        f.carrying = null
        truck.moved++
        if (!follow) {
          // locally, setting the pallet down *is* the business event
          truck.done = Math.min(truck.total, truck.done + 1)
          f.movesToday++
          const site = world.sites[truck.siteId]
          if (truck.flow === 'inbound') {
            site.stock = Math.min(site.capacity, site.stock + 1)
            site.putAwaysToday += rand() < 0.5 ? 1 : 0
          } else site.stock = Math.max(0, site.stock - 1)
        }
      }
      if (f.timer <= 0) {
        if (!follow && truck.done >= truck.total) {
          f.truckId = null
          f.state = 'toCharger'
        } else f.state = 'back'
      }
      break
  }
}

/** Gives every working truck that needs one a forklift. */
function dispatch() {
  const follow = remote()
  for (const t of world.trucks) {
    if (t.phase !== 'working' || forkliftForTruck(t.id)) continue
    if (follow ? t.moved >= t.done && tasksKnown() === false : t.done >= t.total) continue
    let best: Forklift | undefined
    for (const f of world.forklifts) {
      if (f.siteId !== t.siteId || f.state !== 'charging') continue
      // the backend names the forklift; without that, take the best-charged free one
      if (follow && tasksKnown() ? f.task !== t.id : f.battery < 30 || f.resting) continue
      if (!best || f.battery > best.battery) best = f
    }
    if (best) {
      best.truckId = t.id
      best.state = 'toWork'
    }
  }
}

export function stepWorld(dtRaw: number) {
  const dt = Math.min(dtRaw, 0.1)
  world.elapsed += dt
  // a backend's clock arrives in messages; between them it just keeps ticking
  if (remote()) world.clock += dt * clockwork.pace
  else world.clock = 9 * 60 + 40 + world.elapsed / SECONDS_PER_SIM_MINUTE
  for (const t of world.trucks) stepTruck(t, dt)
  dispatch()
  for (const f of world.forklifts) stepForklift(f, dt)
}

/**
 * Puts forklifts already serving the trucks that are docked at start-up right
 * at their work positions, so the scene opens mid-shift rather than at rest.
 */
export function primeWorld() {
  // First truck gets the first forklift, so FL-01 is the one already at work.
  for (const t of world.trucks) {
    if (t.phase !== 'working' || forkliftForTruck(t.id)) continue
    const f = world.forklifts.find((k) => k.siteId === t.siteId && k.state === 'charging' && !k.resting)
    if (f) {
      f.truckId = t.id
      f.state = 'toWork'
    }
  }
  for (const f of world.forklifts) {
    if (f.state !== 'toWork' || !f.truckId) continue
    const truck = world.trucks.find((t) => t.id === f.truckId)!
    const dock = findDock(truck.dockId)!
    f.x = dock.doorX + Math.sin(dock.heading) * 4.4
    f.z = dock.doorZ + Math.cos(dock.heading) * 4.4
    f.heading = dock.heading + (truck.flow === 'outbound' ? Math.PI : 0)
    f.state = 'toPick'
  }
}
