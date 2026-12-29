import type { Json, Lever, Outlook, ProjectionRequest, ProjectionResult } from '../../../domain'
import { steps, type Run } from '../../../twin/scenario'
import { SITE_ORDER } from '../data/sites'
import type { Forklift } from '../types'
import { restore, type Frame } from './recording'
import { pace, stepWorld } from './simulation'
import { SECONDS_PER_SIM_MINUTE, randInt, sequence, world } from './world'

/**
 * A what-if for the yard: the built-in simulation run forward from a frame of the world, as it stands and with some of
 * its assumptions changed. It takes over this module's own world while it runs, so it runs where nobody is looking: in
 * a worker (`projection.worker.ts`), or in a test.
 */

/** Seconds of the simulation taken at once. The step the demo takes at its slowest; nothing in it moves far in one. */
const STEP = 0.1
/** Runs averaged: arrivals and shuttles are partly chance, and one run would show the chance. */
export const RUNS = 5
/** Readings on the way. */
export const READINGS = 24
/** Most forklifts that can be tried beyond the fleet there is. */
const MORE_FORKLIFTS = 3

const scopeOf = (site: string | null) => (site === null ? [...SITE_ORDER] : [site])

/** What can be changed for these sites, as it stands in the world now. */
export function leversOf(site: string | null): Omit<Lever, 'label' | 'unit'>[] {
  const ids = scopeOf(site)
  const docks = world.docks.filter((d) => ids.includes(d.siteId))
  const fleet = world.forklifts.filter((f) => ids.includes(f.siteId))
  return [
    { key: 'arrivals', min: 50, max: 200, step: 10, now: 100 },
    { key: 'handling', min: 50, max: 150, step: 10, now: 100 },
    { key: 'forklifts', min: 1, max: fleet.length + MORE_FORKLIFTS * ids.length, step: 1, now: fleet.filter((f) => !f.resting).length },
    { key: 'bays', min: 0, max: docks.length, step: 1, now: docks.filter((d) => !d.closed).length },
  ]
}

/** The figures followed, in the order shown. Words are put to them by the page, which has the reader's language. */
export const FIGURES: Omit<Outlook, 'label' | 'baseline' | 'scenario'>[] = [
  { key: 'moved', format: 'integer', better: 'more' },
  { key: 'served', format: 'integer', better: 'more' },
  { key: 'bays', format: 'percent' },
  { key: 'stock', format: 'integer' },
  { key: 'battery', format: 'percent', better: 'more' },
]

/** Puts a frame in the world for a run of its own, whoever was in charge when it was taken. */
function begin(frame: Json, luck: number) {
  world.forklifts.length = Math.min(world.forklifts.length, (frame as unknown as Frame).forklifts.length)
  restore(frame)
  Object.assign(pace, { arrivals: 1, handling: 1 })
  // The first run goes on exactly as the demo will; the others meet other trucks.
  if (luck) sequence.write({ ...sequence.read(), seed: (sequence.read().seed + luck * 0x9e3779b1) | 0 })
  if (world.authority === 'local') return
  // A backend knew what comes next and has not said. From here the simulation decides: a free bay is booked again after
  // the time the demo leaves between two trucks.
  for (const f of world.forklifts) f.fix = null
  for (const t of world.trucks) {
    Object.assign(t, { status: null, due: null, fix: null })
    if (t.phase === 'scheduled') Object.assign(t, { fresh: true, timer: randInt(4, 38) })
  }
}

function change(levers: Record<string, number>, site: string | null) {
  const ids = scopeOf(site)
  if (levers.arrivals) pace.arrivals = levers.arrivals / 100
  if (levers.handling) pace.handling = levers.handling / 100
  if (levers.bays !== undefined) {
    const docks = world.docks.filter((d) => ids.includes(d.siteId))
    // Open ones are kept open, and one with a truck on it is the last to be closed.
    const order = [...docks].sort((a, b) => Number(a.closed) - Number(b.closed) || Number(!a.truckId) - Number(!b.truckId))
    order.forEach((d, i) => (d.closed = i >= levers.bays))
  }
  if (levers.forklifts !== undefined) {
    const fleet = world.forklifts.filter((f) => ids.includes(f.siteId))
    const order = [...fleet].sort((a, b) => Number(a.resting) - Number(b.resting) || Number(!a.truckId) - Number(!b.truckId) || b.battery - a.battery)
    order.forEach((f, i) => {
      f.resting = i >= levers.forklifts
      if (f.resting && f.state !== 'charging') Object.assign(f, { truckId: null, carrying: null, state: 'toCharger' })
    })
    // More than there are: hired ones, one to each site in turn, each starting charged beside a charger of its site.
    for (let i = fleet.length; i < levers.forklifts; i++) {
      const at = ids[(i - fleet.length) % ids.length]
      const like = world.forklifts.find((f) => f.siteId === at)
      if (!like) break
      const hired: Forklift = { ...like, id: `hired-${i}`, state: 'charging', truckId: null, task: null, carrying: null, battery: 100, movesToday: 0, resting: false, x: like.homeX, z: like.homeZ, heading: 0, speed: 0, lift: 0, timer: 0 }
      world.forklifts.push(hired)
    }
  }
}

/** `resting` holds a forklift only until it is charged; in a what-if one taken out of service stays out. */
function keepOut(out: ReadonlySet<Forklift>) {
  for (const f of out) f.resting = true
}

function start(frame: Json, request: ProjectionRequest, changed: boolean, luck: number): Run {
  begin(frame, luck)
  if (changed) change(request.levers, request.site)
  const authority = world.authority
  const ids = scopeOf(request.site)
  const fleet = () => world.forklifts.filter((f) => ids.includes(f.siteId))
  const out = new Set(changed && request.levers.forklifts !== undefined ? fleet().filter((f) => f.resting) : [])
  const moves = () => fleet().reduce((a, f) => a + f.movesToday, 0)
  const from = moves()
  let served = 0
  // The share of the bays in use, summed over the steps: at any one moment it says little about a couple of hours.
  const open = world.docks.filter((d) => ids.includes(d.siteId)).length
  const inUse = () => (open ? world.trucks.filter((t) => ids.includes(t.siteId) && (t.phase === 'working' || t.phase === 'docking')).length / open : 0) * 100
  let [sum, taken] = [0, 0]
  return {
    step(minutes) {
      world.authority = 'local'
      world.onTruckGone = (id) => {
        const truck = world.trucks.find((t) => t.id === id)
        if (truck && ids.includes(truck.siteId)) served++
      }
      for (let left = minutes * SECONDS_PER_SIM_MINUTE; left > 1e-6; left -= STEP) {
        keepOut(out)
        stepWorld(Math.min(STEP, left))
        sum += inUse()
        taken++
      }
      world.authority = authority
    },
    read() {
      return {
        moved: moves() - from,
        served,
        bays: taken ? sum / taken : inUse(),
        stock: ids.reduce((a, id) => a + world.sites[id].stock, 0),
        battery: Math.min(...fleet().filter((f) => !out.has(f)).map((f) => f.battery), 100),
      }
    },
  }
}

export type Projected = Omit<ProjectionResult, 'series'> & { series: (Omit<Outlook, 'label'>)[] }

/** The answer to a what-if from a frame of the world. The runs follow one another in the one world this module has. */
export function project(frame: Json, request: ProjectionRequest, runs = RUNS): Projected {
  const work = steps({ minutes: request.minutes, readings: READINGS, runs, start: (changed, luck) => start(frame, request, changed, luck) })
  for (;;) {
    const { done, value } = work.next()
    if (!done) continue
    // Nothing of a run is left behind, the pace and the hired forklifts included.
    begin(frame, 0)
    return { minutes: value.minutes, runs: value.runs, series: FIGURES.map((f) => ({ ...f, baseline: value.baseline[f.key], scenario: value.scenario[f.key] })) }
  }
}
