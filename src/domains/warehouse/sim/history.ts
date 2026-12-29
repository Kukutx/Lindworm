import { CARRIERS } from '../data/catalog'
import type { CarrierId, Dock, Truck } from '../types'
import { world } from './world'

/**
 * What each bay has been doing: one entry per truck visit, observed from the
 * world as it runs. Nothing here decides anything; it only remembers, so the
 * same code keeps the record whether the demo or a backend is in charge.
 */
export interface Visit {
  truckId: string
  carrier: CarrierId
  flow: 'inbound' | 'outbound'
  /** Clock minutes. `end` is null while the truck is still on the bay. */
  start: number
  end: number | null
  pallets: number
  total: number
}

/** Minutes a forklift takes per pallet, for estimating when a bay comes free. */
export const MINUTES_PER_PALLET = 2.4
/** How far back the record goes. */
export const HISTORY_MINUTES = 180
const MAX_VISITS = 24

const visits = new Map<string, Visit[]>()

const listFor = (dockId: string) => {
  let list = visits.get(dockId)
  if (!list) visits.set(dockId, (list = []))
  return list
}

export const visitsOf = (dockId: string): readonly Visit[] => visits.get(dockId) ?? []

export function resetHistory() {
  visits.clear()
}

/** Every bay's record, to keep and to put back with the world it belongs to. */
export const allVisits = {
  read: (): Record<string, Visit[]> => Object.fromEntries([...visits].map(([dock, list]) => [dock, list.map((v) => ({ ...v }))])),
  write(all: Record<string, Visit[]>) {
    visits.clear()
    for (const [dock, list] of Object.entries(all)) visits.set(dock, list.map((v) => ({ ...v })))
  },
}

/** At work on the bay, or pulling up to it and reversing in: docked, as every count calls it. */
const onBay = (dock: Dock): Truck | undefined => world.trucks.find((t) => t.dockId === dock.id && (t.phase === 'working' || t.phase === 'docking'))

/** Minutes until a truck on its bay leaves it: the rest of its way in, if it is still docking, and of its work. */
export const minutesOnBay = (truck: Truck, minutesLeft: (t: Truck) => number) =>
  truck.phase === 'docking' ? minutesLeft(truck) + (truck.total - truck.done) * MINUTES_PER_PALLET : Math.max(1, minutesLeft(truck))

/** Call every frame (it is a handful of comparisons): opens, updates and closes visits. */
export function recordHistory() {
  const now = world.clock
  for (const dock of world.docks) {
    const list = listFor(dock.id)
    const open = list.length && list[list.length - 1].end === null ? list[list.length - 1] : null
    const truck = onBay(dock)

    if (open && (!truck || truck.id !== open.truckId)) open.end = Math.max(open.start, now)
    if (truck && (!open || truck.id !== open.truckId)) {
      // A truck first seen part-way through its work has been here a while already.
      const start = now - truck.done * MINUTES_PER_PALLET
      list.push({ truckId: truck.id, carrier: truck.carrier, flow: truck.flow, start, end: null, pallets: truck.done, total: truck.total })
    } else if (truck && open) {
      open.pallets = truck.done
      open.total = truck.total
    }

    while (list.length > MAX_VISITS || (list.length && list[0].end !== null && list[0].end < now - HISTORY_MINUTES)) list.shift()
  }
}

/**
 * Demo only: fills in a plausible morning before the simulation's first
 * minute, so the timeline does not open empty. A backend has a real record;
 * its history starts when the view connects.
 */
export function seedHistory() {
  const carriers = Object.keys(CARRIERS) as CarrierId[]
  recordHistory()
  world.docks.forEach((dock, index) => {
    // A small generator of its own, so seeding never disturbs the simulation's random sequence.
    let state = (index + 1) * 2654435761
    const rand = () => {
      state = (state * 1664525 + 1013904223) >>> 0
      return state / 2 ** 32
    }
    const list = listFor(dock.id)
    const open = list.find((v) => v.end === null)
    const past: Visit[] = []
    let cursor = (open ? open.start : world.clock - rand() * 6) - (4 + rand() * 7)
    let number = 2000 - index * 13
    while (cursor > world.clock - HISTORY_MINUTES + 20) {
      const total = 5 + Math.floor(rand() * 5)
      const start = cursor - total * MINUTES_PER_PALLET - rand() * 4
      past.unshift({
        truckId: `TRK-${(number -= 7 + Math.floor(rand() * 20))}`,
        carrier: carriers[Math.floor(rand() * carriers.length)],
        flow: rand() < 0.5 ? 'inbound' : 'outbound',
        start,
        end: cursor,
        pallets: total,
        total,
      })
      cursor = start - (5 + rand() * 12)
    }
    list.unshift(...past)
  })
}

export interface Booking {
  truck: Truck
  /** Estimated clock minutes it reaches the bay and leaves it. */
  start: number
  end: number
}

/** Trucks on their way to a bay, on the road or at the gate, with when they are expected to occupy it. One docking is on it. */
export function bookingsOf(dockId: string, minutesLeft: (t: Truck) => number): Booking[] {
  return world.trucks
    .filter((t) => t.dockId === dockId && (t.phase === 'enroute' || t.phase === 'gate'))
    .map((truck) => {
      const start = world.clock + minutesLeft(truck)
      return { truck, start, end: start + truck.total * MINUTES_PER_PALLET }
    })
}
