import type { Json, Ref, Trace, Track } from '../../../domain'
import { TRUCK, groundY } from '../data/sites'
import type { CarrierId, Forklift, PathLeg, Shipment, Truck } from '../types'
import { seenSince } from './alerts'
import { allVisits, type Visit } from './history'
import { angDiff } from './path'
import { allReadings, type Reading } from './trend'
import { turns, type TurnsFrame } from './turns'
import { UNPLANNED, arrivalLegs, departureLegs, findDock, sequence, siteById, world, type World } from './world'

/**
 * The yard as plain JSON, and back again.
 *
 * A frame holds everything that changes: the vehicles, the bays, the sites' numbers, the feed, and what the panels
 * remember (each bay's record, the readings behind a trend, when an alert began), with where the generators have got
 * to. What a truck drives along is worked out again from its bay instead of being kept. So a frame put back is the
 * world as it was, to the last digit: the simulation goes on from it exactly as it did, which is what replay, going
 * back to the present and a projection from now all rest on.
 *
 * Bays, chargers, forklifts and truck slots are the layout's, the same ones for as long as the sites are, so a frame
 * keeps them in order and is written back onto the objects the scene already holds.
 */

/** Which of its bay's routes a truck has: the way in, the way out, or none yet. */
type Route = 'in' | 'out' | ''
type TruckFrame = Omit<Truck, 'legs'> & { route: Route }

export interface Frame {
  clock: number
  elapsed: number
  sequence: ReturnType<typeof sequence.read>
  sites: Record<string, Pick<World['sites'][string], 'stock' | 'capacity' | 'outboundToday' | 'putAwaysToday' | 'onTime' | 'inventory'>>
  docks: { truckId: string | null; trucksToday: number; closed: boolean }[]
  chargers: { sessionsToday: number; energyToday: number }[]
  trucks: TruckFrame[]
  forklifts: Forklift[]
  events: World['events']
  shipments: Record<string, Shipment>
  visits: Record<string, Visit[]>
  readings: Reading[]
  alerts: Record<string, number>
  /** Which forklift waits for which; not in a recording from before they did. */
  turns?: TurnsFrame
}

const routeOf = (t: Truck): Route => (t.legs.length === 0 ? '' : t.legs.length === 1 ? 'out' : 'in')

/** The world as it is now. The parts are the frame's own: nothing in it changes as the world goes on. */
export function capture(): Json {
  const frame: Frame = {
    clock: world.clock,
    elapsed: world.elapsed,
    sequence: sequence.read(),
    sites: Object.fromEntries(
      Object.values(world.sites).map((s) => [
        s.id,
        { stock: s.stock, capacity: s.capacity, outboundToday: s.outboundToday, putAwaysToday: s.putAwaysToday, onTime: s.onTime, inventory: s.inventory.map((i) => ({ ...i })) },
      ]),
    ),
    docks: world.docks.map((d) => ({ truckId: d.truckId, trucksToday: d.trucksToday, closed: d.closed })),
    chargers: world.chargers.map((c) => ({ sessionsToday: c.sessionsToday, energyToday: c.energyToday })),
    trucks: world.trucks.map((t) => {
      const { legs: _, ...rest } = t
      return { ...rest, route: routeOf(t) }
    }),
    forklifts: world.forklifts.map((f) => ({ ...f })),
    // An entry is written once and never changed.
    events: world.events.slice(),
    shipments: Object.fromEntries(Object.entries(world.shipments).map(([id, s]) => [id, { ...s }])),
    visits: allVisits.read(),
    readings: allReadings.read(),
    alerts: seenSince.read(),
    turns: turns.read(),
  }
  return frame as unknown as Json
}

/** The routes of each bay, which its layout fixes: worked out once, since a replay puts every truck back at each step. */
const routes = new Map<string, { in?: PathLeg[]; out?: PathLeg[] }>()
/** Forgets the routes worked out, when the layout they followed has changed. */
export const forgetRoutes = () => routes.clear()

function legsOf(dockId: string, route: Route): PathLeg[] {
  if (!route) return []
  const dock = findDock(dockId)!
  let known = routes.get(dockId)
  if (!known) routes.set(dockId, (known = {}))
  return route === 'in' ? (known.in ??= arrivalLegs(dock)) : (known.out ??= departureLegs(dock))
}

/** Whether a frame is of this yard: the same bays, forklifts and sites, in the same order. */
export function fits(state: Json): boolean {
  const frame = state as unknown as Partial<Frame> | null
  if (!frame || typeof frame !== 'object' || !Array.isArray(frame.trucks) || !Array.isArray(frame.docks) || !Array.isArray(frame.forklifts) || !Array.isArray(frame.chargers) || !Array.isArray(frame.events)) return false
  if (typeof frame.clock !== 'number' || !frame.sites || !frame.shipments || !frame.visits || !Array.isArray(frame.readings) || !frame.alerts || !frame.sequence) return false
  return (
    frame.docks.length === world.docks.length &&
    frame.chargers.length === world.chargers.length &&
    frame.trucks.length === world.trucks.length &&
    frame.trucks.every((t, i) => t?.dockId === world.trucks[i].dockId) &&
    frame.forklifts.length === world.forklifts.length &&
    frame.forklifts.every((f, i) => f?.id === world.forklifts[i].id) &&
    Object.keys(frame.sites).every((id) => !!siteById(id))
  )
}

/** The program's own carrier had the program's old name in a recording from before it was called Lindworm. */
const carrierNow = (id: CarrierId): CarrierId => (id === 'waretrack' ? 'lindworm' : id)

const between = (a: number, b: number, k: number) => a + (b - a) * k
/** The same for the clock, which a backend may start again at midnight: from 23:59 to 00:01 is two minutes, not a day back. */
const clockBetween = (a: number, b: number, k: number) => (b - a < -720 ? between(a, b + 1440, k) % 1440 : between(a, b, k))

/**
 * Puts a frame back. With the frame after it and how far towards it the moment is (`k`, 0 to 1), what moves stands in
 * between; everything that is counted or decided is as the frame has it.
 */
export function restore(state: Json, after: Json | null = null, k = 0) {
  const frame = state as unknown as Frame
  const next = k > 0 ? (after as unknown as Frame | null) : null
  world.clock = next ? clockBetween(frame.clock, next.clock, k) : frame.clock
  world.elapsed = next ? between(frame.elapsed, next.elapsed, k) : frame.elapsed
  sequence.write(frame.sequence)
  for (const [id, site] of Object.entries(frame.sites)) {
    const mine = siteById(id)
    if (mine) Object.assign(mine, site, { inventory: site.inventory.map((i) => ({ ...i })) })
  }
  frame.docks.forEach((d, i) => world.docks[i] && Object.assign(world.docks[i], d))
  frame.chargers.forEach((c, i) => world.chargers[i] && Object.assign(world.chargers[i], c))
  frame.trucks.forEach((was, i) => {
    const truck = world.trucks[i]
    if (!truck) return
    const { route, ...rest } = was
    // A recording from before trucks had a plan says nothing of it, which is not what the truck here now has.
    Object.assign(truck, UNPLANNED, rest, { carrier: carrierNow(was.carrier), legs: legsOf(was.dockId, route) })
    const to = next?.trucks[i]
    // Between two visits nothing drives from one's place to the other's.
    if (to && to.id === was.id && was.phase !== 'scheduled' && to.phase !== 'scheduled') {
      glide(truck, to, k)
      if (to.route === route && to.leg === was.leg) truck.s = between(was.s, to.s, k)
    }
  })
  frame.forklifts.forEach((was, i) => {
    const forklift = world.forklifts[i]
    if (!forklift) return
    Object.assign(forklift, was)
    const to = next?.forklifts[i]
    if (!to) return
    glide(forklift, to, k)
    forklift.lift = between(was.lift, to.lift, k)
  })
  turns.write(frame.turns, world.forklifts)
  world.events = frame.events.map((e) => (e.params?.carrier === 'waretrack' ? { ...e, params: { ...e.params, carrier: 'lindworm' } } : e))
  for (const id of Object.keys(world.shipments)) delete world.shipments[id]
  for (const [id, s] of Object.entries(frame.shipments)) world.shipments[id] = { ...s }
  allVisits.write(Object.fromEntries(Object.entries(frame.visits).map(([dock, list]) => [dock, list.map((v) => ({ ...v, carrier: carrierNow(v.carrier) }))])))
  allReadings.write(frame.readings)
  seenSince.write(frame.alerts)
}

/**
 * Where a truck or a forklift stands in a frame. Under a backend that is known only while it reports a position:
 * otherwise the picture acts out a likely way, which is no record of where anything went.
 */
export function trace(ref: Ref): Trace | null {
  const list = ref.kind === 'truck' ? 'trucks' : ref.kind === 'forklift' ? 'forklifts' : null
  if (!list) return null
  const i = world[list].findIndex((v) => v.id === ref.id)
  if (i < 0) return null
  const { siteId } = world[list][i]
  const follow = world.authority === 'remote'
  const of = (...keys: string[]) => [list, String(i), ...keys]
  return {
    paths: [of('x'), of('z'), of('id'), of('phase'), of('fix', 'x')],
    at([x, z, id, phase, fix]) {
      // A truck's place in the list is another's before and after its visit.
      if (typeof x !== 'number' || typeof z !== 'number' || id !== ref.id || phase === 'scheduled') return null
      if (follow && typeof fix !== 'number') return null
      return { x, y: groundY(siteId, x, z), z, run: '' }
    },
  }
}

/** Every truck that has come, and every forklift: a truck's place in the list is another's after it. */
export function tracks(): Track[] {
  const of = (list: 'trucks' | 'forklifts', kind: string, wide: number) =>
    world[list].map(({ siteId }, i): Track => {
      const follow = world.authority === 'remote'
      const at = (...keys: string[]) => [list, String(i), ...keys]
      return {
        paths: [at('x'), at('z'), at('id'), at('phase'), at('fix', 'x')],
        at([x, z, id, phase, fix]) {
          if (typeof x !== 'number' || typeof z !== 'number' || phase === 'scheduled' || (follow && typeof fix !== 'number')) return null
          return { x, y: groundY(siteId, x, z), z, run: String(id), kind, wide }
        },
      }
    })
  return [...of('trucks', 'truck', TRUCK.width), ...of('forklifts', 'forklift', 1.3)]
}

function glide(it: { x: number; z: number; heading: number; speed: number }, to: { x: number; z: number; heading: number; speed: number }, k: number) {
  it.x = between(it.x, to.x, k)
  it.z = between(it.z, to.z, k)
  it.heading += angDiff(to.heading, it.heading) * k
  it.speed = between(it.speed, to.speed, k)
}
