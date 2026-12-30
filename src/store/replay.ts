import { has } from '../app/config'
import { domain, onDomain, type Ref } from '../domain'
import { t } from '../i18n'
import { Recorder, type Json, type Moment } from '../twin/recorder'
import type { Sample } from '../scene/way'
import { useStore } from './useStore'

/**
 * Going back in the world's time.
 *
 * While the world runs, its state is taken twice a second (`Recorder`), for as far back as `FRAMES` reaches. A replay
 * puts the world in a state from there, between two of them, and moves on through them at the speed the clock's
 * controls have; the world itself waits, and what a backend reports is left alone. Leaving it puts back the state the
 * world had, or takes the backend's as it is by then. All of it works for any domain that can say its state as JSON
 * and take it back (`Domain.recording`), and a recording can be saved to a file and opened again.
 */

/** Seconds of the world running between two frames taken, and how many are kept: half an hour at normal speed. */
export const SECONDS_PER_FRAME = 0.5
const FRAMES = 3600
/** How far back a replay opens: this many seconds of it at normal speed. */
const LEAD_S = 45

/** The replay on screen: what it can show, where it is, in minutes on the world's clock. */
export interface Replay {
  from: number
  to: number
  at: number
  /** The file it was read from; null for what this view has watched itself. */
  file: string | null
  /** What happened in it, for the marks on its line. */
  marks: { at: number; tone: string; text: string }[]
}

const fresh = () => new Recorder({ every: 0, keep: Infinity, most: FRAMES })
let watched = fresh()
/** The recording on screen: the one watched, or one from a file. */
let shown: Recorder | null = null
/** The world as it was when the replay began. */
let resume: Json = null
let pastBefore: Json = null
let speedBefore: 0 | 1 | 2 | 4 = 1
let at = 0
let dirty = false
let since = SECONDS_PER_FRAME
let told = 0

const store = () => useStore.getState()

/** Minutes of the world between two frames, over the whole recording. */
const perFrame = (r: Recorder) => (r.span ? (r.span.to - r.span.from) / Math.max(1, r.length - 1) : 0)
/** Past this many times the usual stretch between two frames, the view was away (a sleeping tab, another replay). */
const AWAY = 12
const gapOf = (r: Recorder) => Math.max(perFrame(r) * AWAY, 0.5)

/** Whether there is a past to show yet. */
/** Whether there is a past to keep: none of a world in which nothing goes on. */
export const keepsPast = () => has('replay') && !domain().runtime.still?.()
export const canReplay = () => keepsPast() && watched.length > 2

/** The world moves on by a frame drawn: by its own rules, or through its past. */
export function runWorld(dt: number) {
  const { runtime, recording } = domain()
  if (shown) return play(dt)
  const { speed } = store()
  let ran = dt * speed
  if (runtime.live()) {
    // A backend keeps its own time: the picture has to cover real elapsed
    // time even when frames are slow or the tab was asleep, so take as many
    // fixed steps as it takes (bounded, so a long sleep cannot stall a frame).
    for (let left = Math.min(dt, 3); left > 1e-4; left -= 0.1) runtime.step(Math.min(0.1, left))
    // Nothing is known of the time without a link, nor before the first state arrives.
    ran = runtime.link() === 'live' ? dt : 0
  } else {
    // The demo owns its time; faster rates just run whole extra steps.
    for (let i = speed; i > 0; i--) runtime.step(dt)
  }
  runtime.observe()
  since += ran
  if (!ran || since < SECONDS_PER_FRAME || !keepsPast()) return
  since = 0
  watched.take(runtime.clock(), recording.capture())
}

function show(moment: Moment) {
  domain().recording.restore(moment.state, moment.next, moment.k)
}

function play(dt: number) {
  const { speed, replay } = store()
  if (!shown || !replay) return
  if (speed && at < replay.to) {
    at = Math.min(replay.to, at + (perFrame(shown) / SECONDS_PER_FRAME) * speed * dt)
    dirty = true
  }
  if (!dirty) return
  dirty = false
  let moment = shown.at(at)
  if (!moment) return
  if (moment.until !== undefined && speed) {
    // Nothing was seen between here and there: on to what was.
    at = moment.until
    moment = shown.at(at)!
  }
  show(moment)
  told += dt
  // The line follows a few times a second; the scene, every frame.
  if (told > 0.1 || at === replay.to) {
    told = 0
    useStore.setState({ replay: { ...replay, at }, ...(at === replay.to ? { speed: 0 } : {}) })
    letGo()
  }
}

/** What is picked may not be there yet, or any more, at the moment shown. */
function letGo() {
  const { selection, hover, select, setHover } = store()
  if (selection && !domain().exists(selection)) select(null)
  if (hover && !domain().exists(hover)) setHover(null)
}

function open(recorder: Recorder, file: string | null, past: Json | undefined, start: (from: number, to: number) => number): boolean {
  const { from, to } = recorder.span!
  const { recording, runtime } = domain()
  if (!shown) {
    resume = recording.capture()
    pastBefore = recording.past?.read() ?? null
    speedBefore = store().speed
    runtime.hold(true)
  }
  // What a file remembers in the place of what this view does, for as long as the file is shown.
  recording.past?.write(past === undefined ? pastBefore : past)
  shown = recorder
  shown.gap = gapOf(shown)
  // The feed at the end of it says what happened on the way.
  show(shown.at(to)!)
  const marks = domain()
    .events()
    .map((e) => ({ at: e.at, tone: e.tone, text: e.text }))
    .map((m) => ({ ...m, at: m.at < from - 720 ? m.at + 1440 * Math.round((to - m.at) / 1440) : m.at }))
    .filter((m) => m.at >= from && m.at <= to)
  at = start(from, to)
  dirty = true
  useStore.setState({ replay: { from, to, at, file, marks }, speed: 1, tour: false, whatIf: false })
  show(shown.at(at)!)
  letGo()
  store().bump()
  return true
}

/** Goes back to a moment, or a little way back from now. Says whether there was a past to show. */
export function startReplay(moment?: number): boolean {
  if (!canReplay()) return false
  if (shown && !store().replay?.file) return seek(moment ?? at)
  return open(watched, null, undefined, (from, to) => (moment === undefined ? Math.max(from, to - (perFrame(watched) / SECONDS_PER_FRAME) * LEAD_S) : Math.min(to, Math.max(from, moment))))
}

/** Moves the replay to a moment of it. */
export function seek(moment: number): boolean {
  const { replay } = store()
  if (!shown || !replay || !Number.isFinite(moment)) return false
  at = Math.min(replay.to, Math.max(replay.from, moment))
  dirty = true
  told = 0
  useStore.setState({ replay: { ...replay, at } })
  return true
}

/** Back to the present: the world as it was when the replay began, or as its backend has it by now. */
export function stopReplay() {
  if (!shown) return
  const { recording, runtime } = domain()
  recording.restore(resume, null, 0)
  recording.past?.write(pastBefore)
  shown = null
  resume = null
  useStore.setState({ replay: null, speed: speedBefore })
  runtime.hold(false)
  letGo()
  store().bump()
}

/** How far back a trail goes, in minutes of the world's clock. */
export const TRAIL_MINUTES = 30

/** Where a thing has been, up to now or to the moment a replay shows; null where that is not recorded, or not known. */
export function wayOf(ref: Ref): { samples: Sample[]; to: number; gap: number } | null {
  const past = shown ?? watched
  const trace = has('trail') && past.span ? domain().recording.trace?.(ref) : null
  if (!trace) return null
  const to = shown ? at : past.span!.to
  const samples: Sample[] = []
  // Counts the stretches it was known in: the way through a frame in which it was not is as unknown as one through no frames.
  let stretch = 0
  let before: { at: number; run: string; values: (Json | undefined)[] } | null = null
  past.read(trace.paths, to - TRAIL_MINUTES, to, (moment, values) => {
    const known = trace.at(values)
    if (!known && before) stretch++
    const where = known && { ...known, run: `${stretch}:${known.run}` }
    if (where && before?.run === where.run && trace.corners) {
      const { at: since, run } = before
      const corners = trace.corners(before.values, values)
      corners.forEach((c, i) => samples.push({ at: since + ((moment - since) * (i + 1)) / (corners.length + 1), run, ...c }))
    }
    if (where) samples.push({ at: moment, ...where })
    before = where && { at: moment, run: where.run, values: values.slice() }
  })
  return { samples, to, gap: gapOf(past) }
}

/** The recording there is something to read from: the one on screen, which stays as it is, or else what is being watched. */
export function pastShown(): { past: Recorder; gap: number; still: boolean } {
  const past = shown ?? watched
  return { past, gap: gapOf(past), still: shown !== null }
}

/** Everything watched so far, as a file's content in parts: of a large world it can be more than one string holds. */
export const recordingFile = () => [...(shown ?? watched).write(domain().id, domain().recording.past?.read())]

/** Shows a recording from a file; gives what is wrong with one that cannot be shown, in words. */
export function openRecording(content: string, name: string): string | null {
  if (!has('replay')) return t('Replay is switched off here')
  let recorder: Recorder
  let past: Json
  try {
    const file = JSON.parse(content) as { past?: Json }
    past = file.past ?? null
    recorder = Recorder.open(file, domain().id)
    const end = recorder.at(recorder.span!.to)!
    if (recorder.length < 2 || !domain().recording.fits(end.state) || !domain().recording.fits(recorder.at(recorder.span!.from)!.state)) return t('This recording is of another setup')
  } catch {
    return t('This file is not a recording of this view')
  }
  open(recorder, name, past, (from) => from)
  return null
}

/** Shows what the backend has kept, from before this view was opened too. */
export async function openHistory(): Promise<string | null> {
  const { runtime } = domain()
  const content = await runtime.history?.().catch(() => undefined)
  // Left, or another file opened, while it was on its way.
  if (!store().replay) return null
  if (content === undefined) return t('The backend’s record could not be read')
  return content === null ? t('The backend keeps no record') : openRecording(content, t('The backend’s record'))
}

// Another domain has another past.
onDomain(() => {
  watched = fresh()
  shown = null
  resume = null
  since = SECONDS_PER_FRAME
  if (store().replay) useStore.setState({ replay: null })
})

/** What the button and its key do. */
export function toggleReplay() {
  if (shown) stopReplay()
  else if (!startReplay() && keepsPast()) store().toast(t('Nothing has been recorded yet'), 'blue')
}
