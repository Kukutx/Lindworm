import { useMemo } from 'react'
import { create } from 'zustand'
import { has } from '../app/config'
import { domain, onDomain, type Pose, type Ref } from '../domain'
import { BusyGround, type Area, type Measure, type Spot } from '../scene/busy'
import { keepsPast, pastShown } from './replay'
import { useStore } from './useStore'
import type { Json } from '../twin/recorder'

/**
 * Where it has been busy: everything the view has watched, or the recording it shows, added up on the ground. It is counted
 * a little in each frame drawn, so that a day of a large world holds nothing up, and anew every few seconds while the world
 * goes on. The card is `BusyCard`, the picture on the ground `BusyLayer`.
 */
interface Busy {
  /** What has been counted; null until the first count is through. */
  ground: BusyGround | null
  /** The clock at both ends of what was counted. */
  from: number
  to: number
  what: Measure
  /** The one kind looked at; null for all that move. */
  kind: string | null
}
export const useBusy = create<Busy>(() => ({ ground: null, from: 0, to: 0, what: 'passes', kind: null }))

/** Seconds between two counts of a world that goes on. */
const EVERY = 5
/** Ground counted round the places, as a part of what they take up: the roads there. */
const ROUND = 0.12

/** Whether it can be counted: something moves here, and its way is kept. */
export const countsBusy = () => has('busy') && keepsPast() && !!domain().recording.tracks
/** Whether it can be looked at too: there is a card to show it in. */
export const showsBusy = () => has('detail') && countsBusy()

/** The ground some places take up, with some round it. */
function areaOf(places: readonly string[]): Area {
  const area = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
  for (const id of places) {
    const { origin, bounds } = domain().place(id)
    const [x, z, w, d] = [origin[0] + bounds.c[0], origin[1] + bounds.c[2], bounds.s[0] / 2, bounds.s[2] / 2]
    Object.assign(area, { x0: Math.min(area.x0, x - w), z0: Math.min(area.z0, z - d), x1: Math.max(area.x1, x + w), z1: Math.max(area.z1, z + d) })
  }
  const more = Math.max(area.x1 - area.x0, area.z1 - area.z0) * ROUND
  return { x0: area.x0 - more, z0: area.z0 - more, x1: area.x1 + more, z1: area.z1 + more }
}

type Counted = Pick<Busy, 'from' | 'to'> & { ground: BusyGround }
/** Counts, a frame of the recording at a time; null where nothing is recorded. */
function* count(): Generator<void, Counted | null> {
  const { past, gap } = pastShown()
  if (!past.span || !domain().places.length) return null
  const { from, to } = past.span
  const ground = new BusyGround(areaOf(domain().places))
  const tracks = domain().recording.tracks?.((path) => past.keysUnder(path)) ?? []
  yield
  const starts: number[] = []
  const paths = tracks.flatMap((track) => (starts.push(0), track.paths))
  for (let i = 1; i < tracks.length; i++) starts[i] = starts[i - 1] + tracks[i - 1].paths.length
  const before = tracks.map(() => null as (Json | undefined)[] | null)
  for (const { at, values } of past.reading(paths, from, to)) {
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]
      const own = values.slice(starts[i], starts[i] + track.paths.length)
      const was = before[i]
      ground.take(i, at, track.at(own), gap, () => (was && track.corners?.(was, own)) ?? [])
      before[i] = own
    }
    yield
  }
  return { ground, from, to }
}

/** A spot where much went on: what it counts, the place it is at, and what stands there or next to it. */
export interface BusySpot extends Spot {
  value: number
  place: string | null
  near: Ref | null
}
/** The busiest spots, of a place or of all of them. */
const spotsOf = (ground: BusyGround, values: Float32Array, site: string | null): BusySpot[] =>
  ground.tops(values, site === null ? ground.area : areaOf([site])).map((p) => ({ ...p, place: site ?? placeAt(p), near: landmarkAt(p, ground.heightAt(p)) }))

/** How far from a spot something can stand that says where it is, in metres. */
const NEAR = 12
const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 0, h: 0, d: 0 }
/** What a reader knows a spot by: what stands there or nearest to it, a machine before the hall it is in. */
function landmarkAt({ x, z }: Spot, y: number): Ref | null {
  let [best, least] = [null as Ref | null, Infinity]
  for (const ref of domain().landmarks?.() ?? []) {
    // On another storey it says nothing.
    if (!domain().poseOf(ref, pose) || Math.abs(pose.y - y) > 2.5) continue
    const [sin, cos, dx, dz] = [Math.sin(pose.heading), Math.cos(pose.heading), x - pose.x, z - pose.z]
    const away = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - pose.w / 2), Math.max(0, Math.abs(dx * sin + dz * cos) - pose.d / 2))
    const far = away + Math.hypot(pose.w, pose.d) / 4
    if (away <= NEAR && far < least) [best, least] = [ref, far]
  }
  return best
}

/** The busiest spots by now or in the recording on screen, counted at once, whatever the card shows; null while nothing is recorded. */
export async function busiest(what: Measure, kind: string | null, site: string | null): Promise<{ from: number; to: number; kinds: string[]; spots: BusySpot[] } | null> {
  const job = count()
  for (let since = performance.now(); ; ) {
    const step = job.next()
    if (step.done) {
      if (!step.value) return null
      const { ground, from, to } = step.value
      return { from, to, kinds: ground.kindsOf(what), spots: spotsOf(ground, ground.sum(what, kind), site) }
    }
    if (performance.now() - since < 12) continue
    // The view goes on meanwhile.
    await new Promise((go) => setTimeout(go))
    since = performance.now()
  }
}

/** What is shown of it: the figures, the strongest and the busiest spots of the place looked at, or of all of them in the overview. */
export function useBusyView() {
  const { ground, what, kind } = useBusy()
  const site = useStore((s) => (s.overview ? null : s.activeSite))
  return useMemo(() => {
    if (!ground) return null
    const values = ground.sum(what, kind)
    const within = site === null ? ground.area : areaOf([site])
    return { ground, values, most: ground.strongest(values, within), tops: spotsOf(ground, values, site), all: site === null }
  }, [ground, what, kind, site])
}
/** The place a spot is in or by, by its id. */
const placeAt = ({ x, z }: { x: number; z: number }): string | null => {
  const away = (id: string) => {
    const { origin, bounds } = domain().place(id)
    return Math.hypot(Math.max(0, Math.abs(x - origin[0] - bounds.c[0]) - bounds.s[0] / 2), Math.max(0, Math.abs(z - origin[1] - bounds.c[2]) - bounds.s[2] / 2))
  }
  return [...domain().places].sort((a, b) => away(a) - away(b))[0] ?? null
}

let job: ReturnType<typeof count> | null = null
/** Seconds since the last count was through, and of what it was. */
let since = Infinity
let counted: { past: unknown; floors: string } | null = null
let worked = 0

/** Goes on counting, a frame drawn's worth of it. */
export function runBusy(dt: number) {
  const { busy, floors } = useStore.getState()
  if (!busy) return
  since += dt
  const { past, still } = pastShown()
  // Another recording, or another storey: what is counted so far is of something else.
  const of = { past, floors: JSON.stringify(floors) }
  if (of.past !== counted?.past || of.floors !== counted.floors) {
    counted = of
    job = count()
  } else if (!job && !still && since >= EVERY && past.length) job = count()
  if (!job) return
  // A quarter of the time there is, as the sun's hours are worked out (`runSun`).
  const now = performance.now()
  const share = Math.min(40, Math.max(5, (now - worked) / 4))
  worked = now
  do {
    const step = job.next()
    if (!step.done) continue
    if (step.value) useBusy.setState(step.value)
    job = null
    since = 0
  } while (job && performance.now() - now < share)
}

const forget = () => {
  job = null
  counted = null
  since = Infinity
}
onDomain(() => {
  forget()
  useBusy.setState({ ground: null, kind: null, what: 'passes' })
})
useStore.subscribe((now, was) => {
  if (now.busy === was.busy) return
  forget()
  if (!now.busy) useBusy.setState({ ground: null })
})
