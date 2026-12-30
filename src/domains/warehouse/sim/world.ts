import { CUSTOMERS, DESTINATIONS, FIRST_NAMES, FORKLIFT_MODEL, LAST_NAMES, PRODUCTS, addedCarriers } from '../data/catalog'
import { ALL_SITES, LAYOUTS, SITES, hasSite } from '../data/sites'
import type { CarrierId, Charger, Container, Dock, EntityRef, Forklift, OpsEvent, Pallet, PathLeg, Shipment, SiteId, Truck, Vec2, Warehouse } from '../types'
import type { DelayReason } from '../protocol/contract'
import { buildLeg } from './path'
import { turns } from './turns'

/* ---------------------------------------------------------------- */
/*  Deterministic randomness so every load opens on the same scene    */
/* ---------------------------------------------------------------- */
let seed = 20260419
export const rand = () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const randInt = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
export const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]

/** One simulated minute passes every five real seconds. */
export const SECONDS_PER_SIM_MINUTE = 5
/**
 * Minutes a second adds to a backend's clock. The demo's is fixed. A backend has a pace of its own, a real one
 * one minute in sixty seconds, which is what it is taken to be until its clock messages have shown it (`remote.ts`).
 */
export const REAL_PACE = 1 / 60
export const clockwork = { pace: REAL_PACE }
/** Seconds a minute of the clock takes, whoever keeps it. */
export const secondsPerMinute = () => (world.authority === 'remote' ? 1 / clockwork.pace : SECONDS_PER_SIM_MINUTE)
export const ROAD_LANE = 39
export const ROAD_SPEED = 6.4
export const YARD_SPEED = 3.1
export const REVERSE_SPEED = 1.7

export interface World {
  elapsed: number
  /** Minutes since midnight. */
  clock: number
  sites: Record<SiteId, Warehouse>
  docks: Dock[]
  chargers: Charger[]
  trucks: Truck[]
  forklifts: Forklift[]
  pallets: Pallet[]
  containers: Container[]
  events: OpsEvent[]
  shipments: Record<string, Shipment>
  onTruckGone: ((id: string) => void) | null
  /**
   * Who decides what happens. `local`: the built-in simulation makes every
   * business decision. `remote`: a backend does, and the simulation only
   * animates vehicles so the picture catches up with what was reported.
   */
  authority: 'local' | 'remote'
  /** Connection to the backend, for the status pill. */
  link: 'demo' | 'connecting' | 'live' | 'offline'
}

/** Shipments are keyed by ids a backend chooses: a map with no prototype keeps an id such as `"__proto__"` an ordinary key. */
export const shipmentMap = (): Record<string, Shipment> => Object.create(null)

export const world: World = {
  elapsed: 0,
  clock: 9 * 60 + 40,
  sites: structuredClone(SITES),
  docks: [],
  chargers: [],
  trucks: [],
  forklifts: [],
  pallets: [],
  containers: [],
  events: [],
  shipments: shipmentMap(),
  onTruckGone: null,
  authority: 'local',
  link: 'demo',
}

let eventCounter = 0
/** Adds a line to the activity feed (newest first, capped). */
export function logEvent(code: OpsEvent['code'], params: OpsEvent['params'], tone: OpsEvent['tone'], ref: EntityRef, minutesAgo = 0) {
  world.events.unshift({ id: ++eventCounter, at: world.clock - minutesAgo, code, params, tone, ref })
  if (world.events.length > 40) world.events.length = 40
}

/* ---------------------------------------------------------------- */
/*  Lookups                                                           */
/* ---------------------------------------------------------------- */
export const toWorld = (siteId: SiteId, p: Vec2): Vec2 => {
  const o = SITES[siteId].origin
  return [o[0] + p[0], o[1] + p[1]]
}
export const findDock = (id: string) => world.docks.find((d) => d.id === id)
/** A site by an id from outside. Own keys only, so `"__proto__"` names no site and nothing is written onto a prototype. */
export const siteById = (id: unknown) => (typeof id === 'string' && Object.hasOwn(world.sites, id) ? world.sites[id as SiteId] : undefined)
export const findTruck = (id: string) => world.trucks.find((t) => t.id === id && t.phase !== 'scheduled')
export const findForklift = (id: string) => world.forklifts.find((f) => f.id === id)
/** Full enough to count as charged: on its charger, the forklift is then idle and a rest ends. */
export const isCharged = (f: { battery: number }) => f.battery >= 99.5
export const findPallet = (id: string) => world.pallets.find((p) => p.id === id)
export const findCharger = (id: string) => world.chargers.find((c) => c.id === id)
export const findContainer = (id: string) => world.containers.find((c) => c.id === id)
export const forkliftForTruck = (truckId: string) => world.forklifts.find((f) => f.truckId === truckId)

/* ---------------------------------------------------------------- */
/*  Routes                                                            */
/* ---------------------------------------------------------------- */
const PASS = 9.5

/** Road → gate, gate → past the bay, then reverse into the bay. */
export function arrivalLegs(dock: Dock): PathLeg[] {
  const L = LAYOUTS[dock.siteId]
  const w = (x: number, z: number) => toWorld(dock.siteId, [x, z])
  const [ox, oz] = SITES[dock.siteId].origin
  const bx = dock.x - ox
  const bz = dock.z - oz
  const lane = L.zLane
  const road: Vec2[] =
    L.entry === 'front'
      ? [w(L.gateX + 104, ROAD_LANE), w(L.gateX, ROAD_LANE), w(L.gateX, lane + 4.6)]
      : [w(L.gateX, lane - 96), w(L.gateX, lane - 13.5)]
  if (dock.heading !== 0) {
    // Side bay: carry straight on up the gate lane, past the bay, and back in.
    return [
      buildLeg(road, ROAD_SPEED, false, 5),
      buildLeg([w(L.gateX, lane + 4.6), w(L.gateX, bz - PASS)], YARD_SPEED),
      buildLeg([w(L.gateX, bz - PASS), w(L.gateX, bz), w(bx, bz)], REVERSE_SPEED, true, 6.5),
    ]
  }
  const yard: Vec2[] =
    L.entry === 'front'
      ? [w(L.gateX, lane + 4.6), w(L.gateX, lane), w(bx - PASS, lane)]
      : [w(L.gateX, lane - 13.5), w(L.gateX, lane), w(bx - PASS, lane)]
  return [
    buildLeg(road, ROAD_SPEED, false, 5),
    buildLeg(yard, YARD_SPEED, false, 5.5),
    buildLeg([w(bx - PASS, lane), w(bx, lane), w(bx, bz)], REVERSE_SPEED, true, 6.5),
  ]
}

export function departureLegs(dock: Dock): PathLeg[] {
  const L = LAYOUTS[dock.siteId]
  const w = (x: number, z: number) => toWorld(dock.siteId, [x, z])
  const [ox, oz] = SITES[dock.siteId].origin
  const bx = dock.x - ox
  const bz = dock.z - oz
  const out: Vec2[] = [w(L.exitX, L.zLane), w(L.exitX, ROAD_LANE), w(L.exitX - 118, ROAD_LANE)]
  const first: Vec2[] = dock.heading !== 0 ? [w(bx, bz), w(L.gateX, bz), w(L.gateX, L.zLane)] : [w(bx, bz), w(bx, L.zLane)]
  return [buildLeg([...first, ...out], ROAD_SPEED, false, 5.5)]
}

/* ---------------------------------------------------------------- */
/*  Identity generators                                               */
/* ---------------------------------------------------------------- */
let truckCounter = 2612
let shipmentCounter = 78470

/** Where the generators have got to: with the world itself, all that decides what the simulation does next. */
export const sequence = {
  read: () => ({ seed, event: eventCounter, truck: truckCounter, shipment: shipmentCounter }),
  write(at: { seed: number; event: number; truck: number; shipment: number }) {
    seed = at.seed
    eventCounter = at.event
    truckCounter = at.truck
    shipmentCounter = at.shipment
  },
}
const letters = 'ABCDEHKLMNPRTWXYZ'
export const makePlate = () =>
  `${pick([...letters])}${pick([...letters])}${pick([...letters])}-${randInt(1000, 9899)}`
export const makeName = () => `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`

export function makeShipment(truck: Truck, id?: string, customer?: string, destination?: string): Shipment {
  const now = world.clock
  const s: Shipment = {
    id: id ?? `SHP-${(shipmentCounter += randInt(1, 6))}`,
    truckId: truck.id,
    customer: customer ?? pick(CUSTOMERS),
    destination:
      truck.flow === 'inbound' ? `${truck.siteId} ${SITES[truck.siteId].name}` : (destination ?? pick(DESTINATIONS)),
    confirmedAt: now - randInt(150, 185),
    pickedAt: now - randInt(70, 86),
    loadedAt: now - randInt(26, 32),
    transitAt: now - randInt(4, 14),
  }
  world.shipments[s.id] = s
  return s
}

const CARRIER_POOL: CarrierId[] = ['lindworm', 'nordline', 'cargoviva', 'bluepeak', 'nordline', 'lindworm']

/** Gives a recycled truck slot a brand new identity before it drives in. */
export function rollIdentity(t: Truck) {
  delete world.shipments[t.shipmentId]
  t.id = `TRK-${(truckCounter += randInt(3, 28))}`
  // Carriers a deployment has added take their turn on the road with the built-in ones.
  const added = addedCarriers()
  t.carrier = pick(added.length ? [...CARRIER_POOL, ...added, ...added] : CARRIER_POOL)
  t.driver = makeName()
  t.plate = makePlate()
  t.flow = rand() < 0.55 ? 'inbound' : 'outbound'
  t.total = randInt(5, 8)
  t.capacity = t.total + randInt(1, 3)
  t.done = 0
  t.shipmentId = makeShipment(t).id
  t.fresh = false
  t.held = false
  t.moved = 0
}

/** Nothing said of when a truck is due, or why it is late. */
export const UNPLANNED: Pick<Truck, 'planned' | 'arrived' | 'delayReason'> = { planned: null, arrived: null, delayReason: null }

/** Minutes a truck on the road takes to the gate, along the way it is drawn on. */
export const minutesToGate = (t: Truck) => (t.legs.length && t.leg === 0 ? (t.legs[0].length - t.s) / t.legs[0].speed / secondsPerMinute() : 0)

/** To the minute; plain 0 for what rounds to it from below, which JSON has no other for. */
const whole = (minutes: number) => Math.round(minutes) || 0
/** Minutes from one time of day to another, the short way round midnight. */
const minutesBetween = (from: number, to: number) => ((((to - from + 720) % 1440) + 1440) % 1440) - 720

/** Whether a truck is on the road: by its backend where one says so, whatever the view has drawn meanwhile. */
export const onTheRoad = (t: Truck) => (t.status === null ? t.phase === 'enroute' : t.status === 'enroute')

/**
 * How many minutes after its plan a truck gets to the gate, or got there; below 0 before it. Null where that has not been
 * said: a truck is then drawn on its way at a pace of the view's own, which tells nothing of when it comes. One that is
 * past its time and still on the road is at least as late as it is now.
 */
export function truckLateness(t: Truck): number | null {
  if (t.planned == null) return null
  if (t.arrived != null) return whole(minutesBetween(t.planned, t.arrived))
  if (!onTheRoad(t)) return null
  const soFar = Math.floor(minutesBetween(t.planned, world.clock))
  const expected = t.status === null ? world.clock + minutesToGate(t) : t.due
  if (expected === null) return soFar > 0 ? soFar : null
  return Math.max(whole(minutesBetween(t.planned, expected)), soFar)
}

const REASONS: DelayReason[] = ['traffic', 'earlier_stop', 'weather', 'breakdown']
/**
 * The demo's plan for a truck that gets to the gate at `arrival`: most are within a couple of minutes of it, one in six is
 * well behind for a reason. Told by its number and not by the generator, so that what happens in the demo does not hang on it.
 */
export function bookSlot(t: Truck, arrival: number) {
  const n = Number(/\d+/.exec(t.id)?.[0] ?? 0)
  const late = n % 6 === 0
  t.planned = Math.round(arrival) - (late ? 16 + (n % 23) : (n % 5) - 2)
  t.delayReason = late ? REASONS[Math.floor(n / 6) % REASONS.length] : null
}

/* ---------------------------------------------------------------- */
/*  Seed                                                              */
/* ---------------------------------------------------------------- */
interface TruckSeed {
  bay: number
  id: string
  carrier: CarrierId
  flow: 'inbound' | 'outbound'
  phase: 'working' | 'gate' | 'scheduled'
  done: number
  total: number
  capacity: number
  shipment: string
  customer: string
  destination?: string
  driver: string
  plate: string
  delay?: number
}

const TRUCK_SEEDS: Record<SiteId, TruckSeed[] | undefined> = {
  'WH-01': [
    { bay: 0, id: 'TRK-2051', carrier: 'lindworm', flow: 'outbound', phase: 'working', done: 2, total: 6, capacity: 7, shipment: 'SHP-78442', customer: 'Northwind Supply', destination: 'Philadelphia, PA', driver: 'Maya Reyes', plate: 'KTR-4410' },
    { bay: 1, id: 'TRK-2287', carrier: 'bluepeak', flow: 'inbound', phase: 'gate', done: 0, total: 6, capacity: 8, shipment: 'SHP-78447', customer: 'Fairway Foods', driver: 'Omar Novak', plate: 'BPK-7731' },
  ],
  'WH-02': [
    { bay: 0, id: 'TRK-2104', carrier: 'nordline', flow: 'inbound', phase: 'working', done: 3, total: 6, capacity: 8, shipment: 'SHP-78444', customer: 'Lumen Home', driver: 'Iris Brandt', plate: 'NDL-2204' },
    { bay: 2, id: 'TRK-2127', carrier: 'bluepeak', flow: 'outbound', phase: 'working', done: 4, total: 7, capacity: 8, shipment: 'SHP-78446', customer: 'Harbor & Co.', destination: 'Hartford, CT', driver: 'Theo Okafor', plate: 'BPK-1187' },
    { bay: 1, id: 'TRK-2163', carrier: 'cargoviva', flow: 'inbound', phase: 'scheduled', done: 0, total: 7, capacity: 9, shipment: 'SHP-78449', customer: 'Halcyon Retail', driver: 'Nina Patel', plate: 'CGV-6120', delay: 6 },
    { bay: 3, id: 'TRK-2190', carrier: 'lindworm', flow: 'outbound', phase: 'scheduled', done: 0, total: 6, capacity: 7, shipment: 'SHP-78451', customer: 'Oakridge Market', destination: 'Albany, NY', driver: 'Jonas Reyes', plate: 'WTK-3052', delay: 34 },
  ],
  'WH-03': [
    { bay: 1, id: 'TRK-2148', carrier: 'bluepeak', flow: 'inbound', phase: 'working', done: 2, total: 6, capacity: 8, shipment: 'SHP-78448', customer: 'Fairway Foods', driver: 'Luis Chen', plate: 'BPK-9043' },
    { bay: 2, id: 'TRK-2603', carrier: 'bluepeak', flow: 'inbound', phase: 'scheduled', done: 0, total: 8, capacity: 8, shipment: 'SHP-78472', customer: 'Harbor & Co.', driver: 'Alex Walsh', plate: 'HUL-7099', delay: 10 },
    { bay: 0, id: 'TRK-2611', carrier: 'nordline', flow: 'outbound', phase: 'scheduled', done: 0, total: 6, capacity: 7, shipment: 'SHP-78474', customer: 'Sunvale Grocers', destination: 'Stamford, CT', driver: 'Zoe Tanaka', plate: 'NDL-5568', delay: 44 },
  ],
  'WH-04': [
    { bay: 0, id: 'TRK-2205', carrier: 'lindworm', flow: 'inbound', phase: 'working', done: 2, total: 6, capacity: 7, shipment: 'SHP-78450', customer: 'Oakridge Market', driver: 'Sam Chen', plate: 'ZBY-5648' },
    { bay: 4, id: 'TRK-2229', carrier: 'nordline', flow: 'outbound', phase: 'working', done: 3, total: 6, capacity: 7, shipment: 'SHP-78452', customer: 'Harbor & Co.', destination: 'Providence, RI', driver: 'Noah Tanaka', plate: 'CRX-5820' },
    { bay: 2, id: 'TRK-2307', carrier: 'nordline', flow: 'inbound', phase: 'scheduled', done: 0, total: 8, capacity: 8, shipment: 'SHP-78456', customer: 'Sunvale Grocers', driver: 'Ada Larsen', plate: 'EKT-2697', delay: 8 },
    { bay: 1, id: 'TRK-2481', carrier: 'cargoviva', flow: 'inbound', phase: 'scheduled', done: 0, total: 10, capacity: 10, shipment: 'SHP-78466', customer: 'Halcyon Retail', driver: 'Alex Haddad', plate: 'WKH-3157', delay: 19 },
  ],
  'WH-05': [
    { bay: 0, id: 'TRK-2339', carrier: 'cargoviva', flow: 'outbound', phase: 'working', done: 1, total: 5, capacity: 6, shipment: 'SHP-78458', customer: 'Lumen Home', destination: 'Albany, NY', driver: 'Iris Okafor', plate: 'CGV-4471' },
    { bay: 1, id: 'TRK-2574', carrier: 'nordline', flow: 'inbound', phase: 'working', done: 2, total: 6, capacity: 8, shipment: 'SHP-78462', customer: 'Northwind Supply', driver: 'Theo Brandt', plate: 'NDL-8830' },
    { bay: 2, id: 'TRK-2372', carrier: 'lindworm', flow: 'inbound', phase: 'scheduled', done: 0, total: 6, capacity: 6, shipment: 'SHP-78460', customer: 'Sunvale Grocers', driver: 'Luis Walsh', plate: 'TTC-2870', delay: 12 },
    { bay: 3, id: 'TRK-2390', carrier: 'bluepeak', flow: 'outbound', phase: 'scheduled', done: 0, total: 7, capacity: 8, shipment: 'SHP-78464', customer: 'Fairway Foods', destination: 'Baltimore, MD', driver: 'Maya Novak', plate: 'BPK-3306', delay: 40 },
  ],
}

const FORKLIFT_SEEDS: Record<string, { operator?: string; battery?: number; moves?: number }> = {
  'FL-01': { operator: 'Sam Haddad', battery: 75, moves: 28 },
  'FL-02': { battery: 64 },
  'FL-03': { battery: 78 },
  'FL-07': { battery: 79 },
  'FL-10': { operator: 'Maya Okafor', battery: 78, moves: 30 },
  'FL-11': { operator: 'Noah Patel', battery: 82, moves: 32 },
  'FL-12': { operator: 'Zoe Larsen', battery: 84, moves: 24 },
  'FL-13': { battery: 90 },
  'FL-15': { battery: 95 },
}

const MONTHS = ['Apr', 'Apr', 'Apr', 'Mar']

/** Sea containers parked in the Riverside yard (local coordinates). */
const CONTAINER_SEEDS: Omit<Container, 'siteId'>[] = [
  { id: 'MAEU 482913-0', line: 'MAERA LINE', kind: "20' dry van", status: 'Stripping', contents: 'Packing Tape · 18 pallets', grossKg: 14280, arrived: 'Apr 18, 07:12', slot: 'Yard C1', color: '#17a79d', x: -3.5, y: 0, z: 9.6, rot: 0.04, lettering: true },
  { id: 'LWKU 220517-4', line: 'Lindworm Freight', kind: "20' dry van", status: 'Stored', contents: 'Cardboard Box (M) · 22 pallets', grossKg: 9640, arrived: 'Apr 16, 13:40', slot: 'Yard C2', color: '#2f5cea', x: -22, y: 0, z: -8.2, rot: 0.02, lettering: false },
  { id: 'LWKU 220533-8', line: 'Lindworm Freight', kind: "20' dry van", status: 'Stored', contents: 'Plastic Container · 16 pallets', grossKg: 11020, arrived: 'Apr 17, 09:05', slot: 'Yard C3', color: '#3b6bee', x: -22, y: 0, z: -5.4, rot: -0.02, lettering: false },
  { id: 'LWKU 220548-8', line: 'Lindworm Freight', kind: "20' dry van", status: 'Awaiting pickup', contents: 'Empty', grossKg: 2230, arrived: 'Apr 19, 11:26', slot: 'Yard C2 · tier 2', color: '#2448c6', x: -22, y: 2.59, z: -6.8, rot: 0.03, lettering: false },
]

export function initWorld() {
  turns.clear()
  // A little history so the feed is not empty when the shift view opens.
  const past: [OpsEvent['code'], OpsEvent['params'] & { site: SiteId }, OpsEvent['tone'], EntityRef, number][] = [
    ['truck.docked', { truck: 'TRK-2148', dock: 'Bay 2', site: 'WH-03' }, 'green', { kind: 'truck', id: 'TRK-2148' }, 14],
    ['stock.low', { product: 'helmet', site: 'WH-01', units: 212 }, 'amber', { kind: 'site', id: 'WH-01' }, 11],
    ['truck.docked', { truck: 'TRK-2229', dock: 'Out 2', site: 'WH-04' }, 'green', { kind: 'truck', id: 'TRK-2229' }, 9],
    ['stock.low', { product: 'led', site: 'WH-04', units: 73 }, 'amber', { kind: 'site', id: 'WH-04' }, 6],
    ['truck.docked', { truck: 'TRK-2051', dock: 'Bay 1', site: 'WH-01' }, 'green', { kind: 'truck', id: 'TRK-2051' }, 4],
    ['truck.inbound', { truck: 'TRK-2287', carrier: 'bluepeak', site: 'WH-01', dock: 'Bay 2' }, 'blue', { kind: 'truck', id: 'TRK-2287' }, 1],
  ]
  for (const [code, params, tone, ref, minutesAgo] of past) if (hasSite(params.site)) logEvent(code, params, tone, ref, minutesAgo)
  if (hasSite('WH-01') && SITES['WH-01'].style === 'depot') {
    for (const c of CONTAINER_SEEDS) {
      const [cx, cz] = toWorld('WH-01', [c.x, c.z])
      world.containers.push({ ...c, siteId: 'WH-01', x: cx, z: cz })
    }
  }
  let forkliftNo = 1
  let palletNo = 1026
  let slot = 0

  for (const siteId of ALL_SITES) {
    const L = LAYOUTS[siteId]
    const [ox, oz] = SITES[siteId].origin
    if (!hasSite(siteId)) {
      // A site this deployment does not have still keeps its numbers, so a
      // forklift or a pallet has the same id whichever sites are switched on.
      forkliftNo += L.chargers.length
      palletNo += L.slots.length
      continue
    }

    // Docks
    const docks: Dock[] = L.bays.map((bay, i) => ({
      id: `${siteId}:${bay.label}`,
      siteId,
      label: bay.label,
      x: ox + bay.x,
      z: oz + (bay.sideZ ?? L.zBay),
      heading: bay.sideZ === undefined ? 0 : Math.PI / 2,
      doorX: ox + (bay.sideZ === undefined ? bay.x : L.x1),
      doorZ: oz + (bay.sideZ ?? L.zf),
      truckId: null,
      trucksToday: randInt(3, 7) + (i === 0 ? 1 : 0),
      closed: false,
    }))
    world.docks.push(...docks)

    // Chargers and the forklifts that live on them
    L.chargers.forEach((c, i) => {
      const fid = `FL-${String(forkliftNo++).padStart(2, '0')}`
      const cid = `${siteId}:C${i + 1}`
      const s = FORKLIFT_SEEDS[fid] ?? {}
      world.chargers.push({
        id: cid,
        siteId,
        label: `C${i + 1}`,
        x: ox + c[0],
        z: oz + c[1],
        forkliftId: fid,
        sessionsToday: randInt(4, 9),
        energyToday: 24 + rand() * 20,
      })
      world.forklifts.push({
        id: fid,
        siteId,
        operator: s.operator ?? makeName(),
        model: FORKLIFT_MODEL,
        chargerId: cid,
        battery: s.battery ?? randInt(62, 96),
        movesToday: s.moves ?? randInt(18, 34),
        state: 'charging',
        truckId: null,
        carrying: null,
        x: ox + c[0],
        z: oz + c[1] + 2.5,
        heading: 0,
        speed: 0,
        lift: 0,
        timer: 0,
        homeX: ox + c[0],
        homeZ: oz + c[1] + 2.5,
        resting: false,
        task: null,
        fix: null,
      })
    })

    // Staged pallets
    const seeded = siteId === 'WH-01' && L.slots[0]?.product === 'helmet'
    L.slots.forEach((sdef, i) => {
      const product = PRODUCTS[sdef.product]
      const quantity = seeded && i === 0 ? 82 : randInt(24, 120)
      world.pallets.push({
        id: `PAL-${palletNo++}`,
        siteId,
        product: sdef.product,
        sku: product.sku,
        status: 'Staged',
        slot: `Yard slot S${String(i + 1).padStart(2, '0')}`,
        quantity,
        weight: Math.round(quantity * product.unitKg + 19),
        lot: seeded && i === 0 ? 'L2501-870' : `L25${String(randInt(1, 4)).padStart(2, '0')}-${randInt(110, 989)}`,
        received:
          seeded && i === 0
            ? 'Apr 19, 16:29'
            : `${pick(MONTHS)} ${randInt(11, 19)}, ${String(randInt(7, 18)).padStart(2, '0')}:${String(randInt(0, 59)).padStart(2, '0')}`,
        x: ox + sdef.p[0],
        z: oz + sdef.p[1],
        rot: sdef.rot ?? 0,
        pin: !!sdef.pin,
      })
    })

    // Trucks: one recyclable slot per bay
    docks.forEach((dock, bayIndex) => {
      const s = TRUCK_SEEDS[siteId]?.find((t) => t.bay === bayIndex)
      const t: Truck = {
        id: s?.id ?? `TRK-pending-${slot}`,
        carrier: s?.carrier ?? 'lindworm',
        driver: s?.driver ?? '',
        plate: s?.plate ?? '',
        siteId,
        dockId: dock.id,
        flow: s?.flow ?? 'inbound',
        phase: 'scheduled',
        done: s?.done ?? 0,
        total: s?.total ?? 6,
        capacity: s?.capacity ?? 7,
        shipmentId: '',
        x: dock.x,
        z: dock.z,
        heading: dock.heading,
        speed: 0,
        legs: [],
        leg: 0,
        s: 0,
        timer: s?.delay ?? randInt(50, 95),
        slot: slot++,
        fresh: !s,
        held: false,
        status: null,
        moved: s?.done ?? 0,
        due: null,
        ...UNPLANNED,
        fix: null,
      }
      if (s) {
        t.shipmentId = makeShipment(t, s.shipment, s.customer, s.destination).id
        if (s.phase === 'working') {
          t.phase = 'working'
          t.timer = 0
          dock.truckId = t.id
          t.arrived = world.clock - Math.round(s.done * 2.4) - 6
          bookSlot(t, t.arrived)
        } else if (s.phase === 'gate') {
          // Already waiting at the gate when the scene opens.
          t.legs = arrivalLegs(dock)
          t.leg = 0
          t.s = Math.max(0, t.legs[0].length - 62)
          const p = t.legs[0].pts
          t.heading = Math.atan2(p[2] - p[0], p[3] - p[1])
          t.speed = t.legs[0].speed
          t.phase = 'enroute'
          dock.truckId = t.id
          bookSlot(t, world.clock + minutesToGate(t))
        }
      }
      world.trucks.push(t)
      // A site a deployment laid out has no opening scene written for it: every other bay is at work, the rest wait.
      if (s || TRUCK_SEEDS[siteId]) return
      t.timer = randInt(6, 20) + bayIndex * 5
      if (bayIndex % 2) return
      rollIdentity(t)
      t.done = t.moved = randInt(1, 3)
      t.phase = 'working'
      t.timer = 0
      dock.truckId = t.id
    })
  }
}

if (!world.docks.length) initWorld()

/**
 * Builds the world again from nothing: after the set of sites has changed, or
 * to put a demo back to its opening scene. Everything that draws the world
 * reads it afresh, so call this before the first frame or accept a jump.
 */
export function resetWorld() {
  seed = 20260419
  eventCounter = 0
  truckCounter = 2612
  shipmentCounter = 78470
  Object.assign(world, { elapsed: 0, clock: 9 * 60 + 40, sites: structuredClone(SITES), docks: [], chargers: [], trucks: [], forklifts: [], pallets: [], containers: [], events: [], shipments: shipmentMap() })
  initWorld()
}
