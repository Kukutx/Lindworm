import { PRODUCTS } from '../data/catalog'
import { LAYOUTS, SITES, TRUCK } from '../data/sites'
import type { Dock, Fix, Forklift, PalletLook, SiteId, Truck } from '../types'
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

/** What of a truck its driving changes. */
type Driven = Pick<Truck, 'x' | 'z' | 'heading' | 'speed' | 'legs' | 'leg' | 's'>

/** Moves a truck along its current leg, no further than `end`. Returns true when the leg is finished. */
function advance(t: Driven, dt: number, stopAtEnd: boolean, end = Infinity): boolean {
  const leg = t.legs[t.leg]
  const remaining = Math.min(leg.length, end) - t.s
  let target = leg.speed
  // Ease off through the yard: the final stretch of the road leg and all of
  // the last metres before a stop are taken slowly.
  if (stopAtEnd) target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, remaining)) + 0.2)
  t.speed = approach(t.speed, target, (t.speed < target ? ACCEL : BRAKE * 1.6) * dt)
  // One that has to wait for another short of the end is not put back where it has come too close.
  t.s = Math.min(leg.length, Math.max(t.s, end), t.s + t.speed * dt)
  const p = sampleLeg(leg, t.s)
  t.x = p.x
  t.z = p.z
  const want = leg.reverse ? Math.atan2(-p.dx, -p.dz) : Math.atan2(p.dx, p.dz)
  t.heading += angDiff(want, t.heading) * Math.min(1, dt * 7)
  if (remaining <= 0.02) {
    t.speed = 0
    return t.s >= leg.length - 0.02
  }
  return false
}

/** Metres from one truck's middle to the next one's in a queue at a gate. */
const QUEUE = 12.5

/** How far a truck on the road may go before it stands behind the one ahead of it, at the gate or on the way there. */
function roomAhead(t: Truck): number {
  let end = Infinity
  for (const o of world.trucks) {
    if (o === t || o.siteId !== t.siteId || !o.legs.length) continue
    // One that has just been let in is still in the way of the next.
    const at = o.phase === 'enroute' || o.phase === 'gate' ? o.s : o.phase === 'docking' && o.leg === 1 ? o.legs[0].length + o.s : -1
    // Two at the same spot: the one that comes first in the list goes first.
    if (at > t.s || (at === t.s && world.trucks.indexOf(o) < world.trucks.indexOf(t))) end = Math.min(end, at - QUEUE)
  }
  return end
}

/** How far ahead a truck looks before it sets off across a yard, in seconds, and in what steps. */
const LOOK = { over: 70, step: 0.25 }
/** A truck is taken as three circles in a row; two trucks keep theirs this many metres apart, middle to middle: one is 2.5 wide. */
const APART = 4.2
const ENDS = [-3.1, 0, 3.1]

function touching(a: Driven, b: Driven) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > APART + 6.2) return false
  const [ax, az, bx, bz] = [Math.sin(a.heading), Math.cos(a.heading), Math.sin(b.heading), Math.cos(b.heading)]
  return ENDS.some((i) => ENDS.some((k) => Math.hypot(a.x + ax * i - b.x - bx * k, a.z + az * i - b.z - bz * k) < APART))
}

/**
 * Whether a truck that sets off now, for its bay or away from it, gets there without meeting another. Those already moving in
 * the yard never stop on their way, so where they will be is known, and a wait always ends. One that leaves also keeps clear
 * of the gate while a truck is there or about to be, which is let in first; not of one an operator holds there, as that
 * may be for hours.
 */
function wayIsClear(t: Truck, legs: Truck['legs'], leg: number): boolean {
  const leaving = leg === 0
  const moving = world.trucks.filter((o) => o !== t && o.siteId === t.siteId && (o.phase === 'docking' || o.phase === 'departing' || (leaving && !o.held && (o.phase === 'enroute' || o.phase === 'gate'))))
  if (!moving.length) return true
  const ghost = (of: Driven, inbound: boolean) => ({ inbound, x: of.x, z: of.z, heading: of.heading, speed: of.speed, legs: of.legs, leg: of.leg, s: of.s })
  type Ghost = ReturnType<typeof ghost>
  /** Moves one on; false once it stands in its bay or has left. */
  const on = (g: Ghost) => {
    if (!advance(g, LOOK.step, g.inbound) || (g.inbound && g.leg === 0)) return true
    if (!g.inbound || g.leg !== 1) return false
    g.leg = 2
    g.s = 0
    return true
  }
  const me = ghost({ ...t, legs, leg, s: 0, speed: 0 }, !leaving)
  let others = moving.map((o) => ghost(o, o.phase !== 'departing'))
  for (let at = 0; at < LOOK.over; at += LOOK.step) {
    if (others.some((o) => touching(me, o))) return false
    if (!on(me)) return true
    others = others.filter(on)
    if (!others.length) return true
  }
  return true
}
/** Seconds between two looks of a truck that waits for its way to be clear. */
const LOOK_AGAIN = 0.5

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
      // The queue at the gate reaches back to where it would come in.
      if (world.trucks.some((o) => o !== t && o.siteId === t.siteId && o.phase === 'enroute' && o.s < QUEUE)) break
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
      if (advance(t, dt, true, follow ? Infinity : roomAhead(t))) {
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
        if (!wayIsClear(t, t.legs, 1)) {
          t.timer = LOOK_AGAIN
          break
        }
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
          if (!wayIsClear(t, departureLegs(dock), 0)) {
            t.timer -= LOOK_AGAIN
            break
          }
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

/** Half a forklift's width, and how far its body reaches before and behind its middle, forks aside. */
const BODY = { side: 0.58, ahead: 1.08 }
/** How long one waits for another that does not move away, in seconds: then it goes on, so that a wait always ends. */
const PATIENCE = 12
const waits = new Map<Forklift, { for: Forklift | null; since: number }>()
const onItsWay = (f: Forklift) => f.state === 'toWork' || f.state === 'toCharger'

/**
 * Whether another forklift on its way is in the way of this one, which is about to go in a direction. Of two that are in each
 * other's way the one that stands already lets the other by.
 */
function heldUp(f: Forklift, hx: number, hz: number, dt: number): boolean {
  const mine = waits.get(f) ?? { for: null, since: 0 }
  waits.set(f, mine)
  const inWay = (o: Forklift, x: number, z: number, room: number) => {
    const [dx, dz] = [x - f.x, z - f.z]
    const ahead = dx * hx + dz * hz
    if (ahead < 0.2) return false
    const along = Math.abs(Math.sin(o.heading) * hx + Math.cos(o.heading) * hz)
    const across = Math.sqrt(Math.max(0, 1 - along * along))
    return Math.abs(dx * hz - dz * hx) < BODY.side + BODY.side * along + BODY.ahead * across && ahead < BODY.ahead + BODY.ahead * along + BODY.side * across + room
  }
  const found = world.forklifts.find((o) => {
    if (o === f || o.siteId !== f.siteId || !onItsWay(o) || Math.abs(o.x - f.x) + Math.abs(o.z - f.z) > 6) return false
    const yields = waits.get(o)?.for === f
    const soon = o.speed * 0.8
    return inWay(o, o.x, o.z, yields ? 0.1 : 0.6) || (!yields && soon > 0.1 && inWay(o, o.x + Math.sin(o.heading) * soon, o.z + Math.cos(o.heading) * soon, 0.6))
  })
  mine.since = found ? mine.since + dt : 0
  mine.for = found && mine.since < PATIENCE ? found : null
  return mine.for !== null
}

/**
 * The ground before a bay, between its door and its truck: the forklift at work there crosses the lane again and again, and
 * turns on it. So it is either at work in there or others pass through, never both; those that pass go first once it stands
 * at the door or in the truck.
 */
interface Crossing {
  work: Forklift | null
  through: Set<Forklift>
  /** Who waits to pass, since when, when they last said so, and how far from the wall they would. */
  asked: Map<Forklift, { since: number; at: number; out: number }>
}
const crossings = new Map<string, Crossing>()
/** How far to either side of a bay's middle a forklift is in the way of the one at work there. */
const CROSSING = 2.75
const crossingOf = (dock: Dock) => {
  let c = crossings.get(dock.id)
  if (!c) crossings.set(dock.id, (c = { work: null, through: new Set(), asked: new Map() }))
  return c
}
/** How far something is from the wall a bay is in. */
const outOf = (dock: Dock, x: number, z: number) => (x - dock.doorX) * Math.sin(dock.heading) + (z - dock.doorZ) * Math.cos(dock.heading)
/** Whether one can pass at that distance from the wall while another stands at its end of the way there. */
const passes = (out: number, stands: number) => Math.abs(out - stands) > BODY.side + BODY.ahead - 0.06
const within = (dock: Dock, x: number, z: number) => {
  const [nx, nz] = [Math.sin(dock.heading), Math.cos(dock.heading)]
  const [dx, dz] = [x - dock.doorX, z - dock.doorZ]
  const out = outOf(dock, x, z)
  return Math.abs(dx * nz - dz * nx) < CROSSING && out > -1 && out < 9
}

/** Whether the forklift of a bay may go about its work there. */
function mayWork(f: Forklift, dock: Dock): boolean {
  const c = crossingOf(dock)
  if (c.work === f) return true
  c.through.delete(f)
  for (const o of c.through) if (o.state === 'charging' || !within(dock, o.x, o.z)) c.through.delete(o)
  for (const [o, { at }] of c.asked) if (o === f || world.elapsed - at > 0.3 || world.elapsed < at) c.asked.delete(o)
  // One that could not pass it where it stands has to wait until it stands at the other end.
  const stands = outOf(dock, f.x, f.z)
  if (c.through.size || [...c.asked.values()].some(({ out }) => passes(out, stands))) return false
  c.work = f
  return true
}
const rests = (f: Forklift, dock: Dock) => {
  const c = crossingOf(dock)
  if (c.work === f) c.work = null
}

/** Whether one on its way may go on in a direction: not before a bay where another is at work. */
function mayPass(f: Forklift, hx: number, hz: number): boolean {
  const ahead = 0.35 + f.speed * 0.25
  let free = true
  for (const dock of world.docks) {
    if (dock.siteId !== f.siteId) continue
    const c = crossingOf(dock)
    const inside = within(dock, f.x, f.z)
    if (!inside && !within(dock, f.x + hx * ahead, f.z + hz * ahead)) {
      if (c.work === f) c.work = null
      c.through.delete(f)
      c.asked.delete(f)
      continue
    }
    if (c.work === f || c.through.has(f)) continue
    // The one that works there may have been called away since.
    if (c.work && (c.work.state === 'charging' || !within(dock, c.work.x, c.work.z))) c.work = null
    const out = outOf(dock, f.x, f.z)
    const there = c.work ? null : world.forklifts.find((o) => o !== f && o.truckId !== null && o.truckId === dock.truckId && !onItsWay(o))
    const last = c.asked.get(f)
    const since = last && world.elapsed - last.at < 0.3 ? last.since : world.elapsed
    // One at work there is soon done. One that only stands there may be waiting for this very one, two bays on: that has to end.
    if (!inside && (c.work || (there && world.elapsed - since < PATIENCE && !passes(out, outOf(dock, there.x, there.z))))) {
      c.asked.set(f, { since, at: world.elapsed, out })
      free = false
    } else {
      c.through.add(f)
      c.asked.delete(f)
    }
  }
  return free
}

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
  const held = onItsWay(f) && (!mayPass(f, dx / d, dz / d) || heldUp(f, dx / d, dz / d, dt))
  const target = aligned && !held ? Math.min(FORK_SPEED, 0.5 + d * 1.2) : 0
  f.speed = approach(f.speed, target, (held ? 8 : 3) * dt)
  f.x += Math.sin(f.heading) * f.speed * dt
  f.z += Math.cos(f.heading) * f.speed * dt
  return false
}

/** Drives along the front of a building: onto the lane first, then on it. */
const driveAlong = (f: Forklift, tx: number, lane: number, dt: number) => driveTo(f, Math.abs(f.z - lane) > 0.12 && Math.abs(tx - f.x) > 1.6 ? f.x + Math.sign(tx - f.x) * 1.5 : tx, lane, dt)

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

interface Lanes {
  /** Along the front of the building to the bays, and back from them: between the doors and the trailers, and past the trailers' ends. */
  out: number
  back: number
  /** Clear of the forks of those on their chargers, and over which stretch that matters. */
  clear: number
  from: number
  to: number
}
const lanes = new Map<SiteId, Lanes>()
/** The lanes of a site, on the plan. One that sets down at a door and one that does at a trailer both leave the first of them free. */
function lanesOf(siteId: SiteId): Lanes {
  let found = lanes.get(siteId)
  if (!found) {
    const { zf, zBay, platform, slots, chargers, doors } = LAYOUTS[siteId]
    const [x, z] = SITES[siteId].origin
    const [out, xs] = [zf + Math.min(DOOR + BODY.ahead + BODY.side + 0.04, (DOOR + zBay - zf - TRUCK.rear - REAR) / 2), chargers.map((c) => c[0])]
    const clear = Math.max(out, Math.max(...chargers.map((c) => c[1])) + 2.5 + 2.3 + BODY.side)
    // Apart from the first, and clear of the edge of a platform and of the pallets that wait in the yard between the bays and the chargers.
    const [first, last] = [Math.min(...xs, ...doors), Math.max(...xs, ...doors)]
    const stored = slots.filter(({ p }) => p[0] > first && p[0] < last)
    const back = [out + BACK, clear + 2 * BODY.side].find((z) => z >= clear + 2 * BODY.side - 0.06 && !stored.some(({ p }) => Math.abs(p[1] - z) < 1.2) && (!platform || z + BODY.side < zf + platform.depth + 0.1)) ?? clear
    lanes.set(siteId, (found = { out: z + out, back: z + back, clear: z + clear, from: x + Math.min(...xs) - 1.6, to: x + Math.max(...xs) + 1.6 }))
  }
  return found
}
const BACK = 2.75
/** How far from a door, and from the end of a trailer, the one at work there stands. */
const DOOR = 2.25
const REAR = 2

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

  const { out: aisle, back: lane, clear, from: left, to: right } = lanesOf(f.siteId)
  if (f.state === 'toCharger') {
    f.lift = approach(f.lift, 0, dt)
    if (f.x === f.homeX) {
      // Before its charger it turns its back to it, and backs in between those that stand there.
      if (!faceTo(f, 0, dt)) return
      f.speed = f.z - f.homeZ > 0.02 && !heldUp(f, 0, -1, dt) ? 1.1 : 0
      f.z = f.speed ? Math.max(f.homeZ, f.z - f.speed * dt) : f.z
      if (f.z - f.homeZ > 0.02) return
      f.z = f.homeZ
      f.state = 'charging'
      const charger = findCharger(f.chargerId)
      if (charger && !follow) charger.sessionsToday++
      return
    }
    // Step out to the lane in front of the building and run along it, never in a straight line through a wall.
    driveAlong(f, f.homeX, lane, dt)
    return
  }
  if (!truck) return

  const dock = findDock(truck.dockId)!
  // n points out of the door, along the parked truck's nose.
  const nx = Math.sin(dock.heading)
  const nz = Math.cos(dock.heading)
  const door = { x: dock.doorX + nx * DOOR, z: dock.doorZ + nz * DOOR, h: dock.heading + Math.PI }
  const rear = { x: dock.x - nx * (TRUCK.rear + REAR), z: dock.z - nz * (TRUCK.rear + REAR), h: dock.heading }
  const from = truck.flow === 'outbound' ? door : rear
  const to = truck.flow === 'outbound' ? rear : door

  if (f.state === 'pick' || f.state === 'drop') rests(f, dock)
  // Nothing more has been reported done yet: it stands by where it is, at the door or in the truck.
  const idle = follow && truck.moved >= truck.done && !f.carrying
  if (idle && f.state === 'back' && crossingOf(dock).work !== f) {
    f.speed = 0
    return
  }
  if (f.state !== 'toWork' && f.state !== 'pick' && f.state !== 'drop' && !mayWork(f, dock)) {
    f.speed = 0
    return
  }

  switch (f.state) {
    case 'toWork':
      // Straight out from between the chargers, along the front of the building, then join the shuttle loop.
      if (Math.abs(f.x - f.homeX) < 0.3 && f.z < clear - 0.1) driveTo(f, f.homeX, clear, dt)
      // past the forks of those that charge
      else if (clear > aisle + 0.1 && f.x > left && f.x < right) driveAlong(f, dock.doorX > f.homeX ? right + 0.5 : left - 0.5, clear, dt)
      else if (dock.heading !== 0 && f.x < dock.doorX + 2) {
        // side dock: round the corner of the building first
        driveAlong(f, dock.doorX + 4, aisle, dt)
      } else if (dock.heading !== 0 ? driveTo(f, dock.doorX + nx * 4, dock.doorZ + nz * 4, dt) : driveAlong(f, dock.doorX, aisle, dt)) f.state = 'toPick'
      break
    case 'toPick':
      f.lift = approach(f.lift, 0, dt * 1.4)
      if (driveTo(f, from.x, from.z, dt) && faceTo(f, from.h, dt)) {
        rests(f, dock)
        if (idle) break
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
  // Whoever has waited longest is served first: with fewer forklifts than bays the last bay would never be.
  const waiting = world.trucks.filter((t) => t.phase === 'working' && !forkliftForTruck(t.id))
  if (waiting.length > 1) waiting.sort((a, b) => (a.arrived ?? 0) - (b.arrived ?? 0))
  for (const t of waiting) {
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

/** When the world was last taken a step on: at another moment it is another world, put back from a frame or begun anew. */
let stepped = -1
export function stepWorld(dtRaw: number) {
  const dt = Math.min(dtRaw, 0.1)
  if (world.elapsed !== stepped) {
    crossings.clear()
    waits.clear()
  }
  world.elapsed += dt
  stepped = world.elapsed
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
