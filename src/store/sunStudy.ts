import { create } from 'zustand'
import { domain, onDomain } from '../domain'
import { clockAt, momentOf, sunAt, sunWay, type SunAt } from '../twin/sun'
import { topOf } from '../twin/shade'
import { SunMap, daily, type Daily, type Trial } from '../twin/sunlight'
import { cam, flyTo, holdAt, landAt } from '../scene/camera'
import { useStore } from './useStore'

/**
 * What is looked at while the sun is (`useStore.sunStudy`): a day and a time of it, a point whose sunlight is counted,
 * and a building that is tried out. It is apart from the world: nothing of it is sent, recorded or remembered.
 */
export interface SunStudy {
  /** `2026-12-21`, and minutes past midnight by the clocks of the place. */
  date: string
  minutes: number
  playing: boolean
  /** Where the sunlight is counted: [x, height, z]. */
  point: [number, number, number] | null
  trial: Trial | null
  /** Hours of sun drawn on the ground; with a building tried out, those it takes away. */
  map: SunMap | null
  /** Counts up as the map is worked out, for what draws it. */
  drawn: number
  /** What was asked for where it is not known yet what stands: done once it is (`runSun`). */
  soon: { point: readonly [number, number] | null; map: [number, number] | null }
}

const NOTHING: SunStudy['soon'] = { point: null, map: null }
export const useSun = create<SunStudy>()(() => ({ date: '2026-06-21', minutes: 720, playing: false, point: null, trial: null, map: null, drawn: 0, soon: NOTHING }))

/** Minutes of the day that go by in a second while it plays: a day in some twenty. */
const PACE = 60
export const TRIAL = { width: [6, 90], depth: [6, 90], height: [3, 120], turn: [-90, 90] } as const

const place = () => domain().sun!
export const dayOf = (date: string): Daily => {
  const { at, north, zone } = place()
  return daily({ date, zone }, { at, north })
}
export const sunNow = ({ date, minutes }: Pick<SunStudy, 'date' | 'minutes'>): { sun: SunAt; way: [number, number, number] } => {
  const { at, north, zone } = place()
  const sun = sunAt(momentOf({ date, zone }, minutes, at), at)
  return { sun, way: sunWay(sun, north) }
}
export const today = () => {
  const { at, zone } = place()
  return clockAt(Date.now(), zone, at)
}

/** The ground in the middle of the room the panels leave. */
export function middle(): [number, number] {
  const [x, z] = holdAt(cam.hold)
  return [cam.gx - x, cam.gz - z]
}

/** Waits for one of the two, or no longer. */
function wait(what: Partial<SunStudy['soon']>) {
  const { soon } = useSun.getState()
  const next = { ...soon, ...what }
  if (next.point !== soon.point || next.map !== soon.map) useSun.setState({ soon: next })
}

/** Counts the hours of sun at a place on the plan: on the ground there, or on the roof over it. */
export function lookAt(at: readonly [number, number]) {
  const shade = place().shade(at)
  // The point there was is not the one asked for.
  if (shade === 'soon') return useSun.setState({ point: null, soon: { ...useSun.getState().soon, point: at } })
  wait({ point: null })
  const [x, z] = at
  const roof = Math.max(landAt(x, z), ...(shade?.over(x, z) ?? []).map((i) => topOf(shade!.blocks[i])))
  useSun.setState({ point: [x, roof + 0.1, z] })
}

/** Counts them at a point somebody touched, on the ground or a roof, once it is known what stands about it. */
export function countAt([x, y, z]: [number, number, number]) {
  if (place().shade([x, z]) === 'soon') return lookAt([x, z])
  wait({ point: null })
  useSun.setState({ point: [x, y + 0.1, z] })
}

export function openSun() {
  const { date, minutes } = today()
  const { rise, set } = dayOf(date)
  // Opened after dark there would be nothing to see.
  const light = rise === null || set === null || (minutes > rise + 20 && minutes < set - 20)
  useSun.setState({ date, minutes: light ? minutes : 720, playing: false, point: null, trial: null, map: null, drawn: 0, soon: NOTHING })
}

/** Another day: the map is of a day, and is worked out again. */
export function setDate(date: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date))) return
  useSun.setState({ date })
  const { map } = useSun.getState()
  if (map) drawMap(map.middle)
}

/** Draws the hours of sun on the ground around the middle of the view, or where a building is tried out; or no more. */
export function drawMap(at: [number, number] | null) {
  const shade = at && place().shade(at)
  wait({ map: shade === 'soon' ? at : null })
  if (!at || !shade || shade === 'soon') return useSun.setState({ map: null, drawn: 0 })
  useSun.setState({ map: new SunMap(shade, dayOf(useSun.getState().date), at), drawn: 0 })
}

export function setTrial(trial: Trial | null) {
  const { map, drawn } = useSun.getState()
  map?.try(trial)
  useSun.setState({ trial, drawn: drawn + 1 })
  // One put where the map does not reach takes it along once it is let go (`settleTrial`).
}

/** Has the map lie round the building that is tried out, once it has come to rest. */
export function settleTrial() {
  const { map, trial, soon } = useSun.getState()
  if (!trial) return
  // One still waited for is asked for where the building is now.
  if (!map) return soon.map ? drawMap([trial.x, trial.z]) : undefined
  const half = (map.size * map.cell) / 2
  if (Math.max(Math.abs(trial.x - map.middle[0]), Math.abs(trial.z - map.middle[1])) > half * 0.45) drawMap([trial.x, trial.z])
}

/** As close as one has to be to take a building of thirty metres by the hand. */
const CLOSE = 3
export function tryBuilding() {
  const [x, z] = middle()
  setTrial({ x, z, width: 24, depth: 16, height: 30, turn: 0 })
  settleTrial()
  if (cam.gzoom >= CLOSE) return
  const [beside, above] = holdAt(cam.hold, CLOSE)
  flyTo(x + beside, z + above, CLOSE)
}

let known: { date: string; daily: Daily } | null = null
/** The day looked at; worked out once. */
export function dayOfNow(): Daily {
  const { date } = useSun.getState()
  if (known?.date !== date) known = { date, daily: dayOf(date) }
  return known.daily
}

/** When it last went on with the map. */
let worked = 0
/** Goes on with what there is to do, a frame's worth of it. */
export function runSun(dt: number) {
  if (!useStore.getState().sunStudy) return
  const { soon } = useSun.getState()
  if (soon.point && place().shade(soon.point) !== 'soon') lookAt(soon.point)
  if (soon.map && place().shade(soon.map) !== 'soon') drawMap(soon.map)
  const { playing, minutes, map, trial, drawn } = useSun.getState()
  if (playing) {
    // From dawn to dusk and round again: the night has nothing to show.
    const { rise, set } = dayOfNow()
    const [from, to] = [(rise ?? 0) - 30, (set ?? 1440) + 30]
    const next = minutes + dt * PACE
    useSun.setState({ minutes: next > to || next < from ? Math.max(0, from) : next })
  }
  // A quarter of the time there is, so that where frames are slow the map does not take as many of them.
  const now = performance.now()
  const share = Math.min(60, Math.max(6, (now - worked) / 4))
  worked = now
  if (map?.work(share)) {
    map.try(trial)
    useSun.setState({ drawn: drawn + 1 })
  }
}

// Another world has another place on the earth, or none.
onDomain(() => {
  known = null
  useSun.setState({ playing: false, point: null, trial: null, map: null, soon: NOTHING })
})
useStore.subscribe((now, was) => {
  if (now.sunStudy && !was.sunStudy) openSun()
  if (!now.sunStudy && was.sunStudy) wait(NOTHING)
})
