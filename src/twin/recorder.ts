/**
 * The past of a world, kept as it goes by.
 *
 * A world hands over its state now and then, as plain JSON; what is kept is every so often the whole of it (a key
 * frame) and in between only what changed. Any moment that is still kept can then be put together again: the state at
 * or before it, the one after it, and how far between the two it lies, for a world to show itself there
 * (`Domain.recording.restore`). Nothing here knows what the state means, so every domain is recorded the same way.
 *
 * Moments are minutes on the world's clock. A clock that starts its day again (23:59 to 00:00) goes on here past 1440.
 */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/** What changed from one state to the next: a new value in place of the old, or the changes under some of its keys. */
export type Patch = { v: Json } | { k: Record<string, Patch>; x?: string[] }

const isObject = (v: unknown): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The change that makes `b` of `a`; null where they are the same. Parts that are the same object are not looked into. */
export function diff(a: Json, b: Json): Patch | null {
  if (a === b) return null
  const lists = Array.isArray(a) && Array.isArray(b) && a.length === b.length
  if (!lists && !(isObject(a) && isObject(b))) return { v: b }
  const [from, to] = [a as Record<string, Json>, b as Record<string, Json>]
  const k: Record<string, Patch> = {}
  let changed = false
  for (const key of Object.keys(to)) {
    const change = Object.hasOwn(from, key) ? diff(from[key], to[key]) : { v: to[key] }
    if (!change) continue
    k[key] = change
    changed = true
  }
  const x = lists ? [] : Object.keys(from).filter((key) => !Object.hasOwn(to, key))
  if (!changed && !x.length) return null
  return x.length ? { k, x } : { k }
}

/** `a` with a change made. `a` itself is left as it is; what did not change is shared with it. */
export function apply(a: Json, patch: Patch): Json {
  if ('v' in patch) return patch.v
  if (Array.isArray(a)) {
    const out = a.slice()
    for (const [key, change] of Object.entries(patch.k)) out[Number(key)] = apply(out[Number(key)], change)
    return out
  }
  const out: Record<string, Json> = { ...(isObject(a) ? a : {}) }
  for (const key of patch.x ?? []) delete out[key]
  for (const [key, change] of Object.entries(patch.k)) out[key] = apply(out[key] ?? null, change)
  return out
}

type Frame = { at: number; state: Json } | { at: number; patch: Patch | null }

/** A recording as a file. */
export interface RecordingFile {
  waretrack: 'recording'
  version: 1
  /** The domain it is of: another cannot show it. */
  domain: string
  frames: Frame[]
  /** What the domain keeps beside the frames (`Domain.recording.past`). */
  past?: Json
}

export interface RecorderOptions {
  /** Minutes between two frames. */
  every?: number
  /** Minutes kept. */
  keep?: number
  /** Frames kept, whatever time they cover. */
  most?: number
  /** Minutes without a frame past which nothing is known in between: the world stands still there instead of gliding. */
  gap?: number
  /** Frames from one key frame to the next. */
  keyEvery?: number
}

export interface Moment {
  state: Json
  next: Json | null
  /** How far towards `next`, 0 to 1. */
  k: number
  /** Where the next frame is, when nothing is known until then. */
  until?: number
}

const DAY = 1440

export class Recorder {
  readonly every: number
  readonly keep: number
  readonly most: number
  gap: number
  private keyEvery: number
  private frames: Frame[] = []
  /** The last state taken, to tell the next one's changes from. */
  private last: Json = null
  private sinceKey = 0
  /** Added to the world's clock, for the days it has started again since the first frame. */
  private days = 0
  /** The state last put together, and of which frame: playing on from it takes one step. */
  private held: { index: number; state: Json } | null = null

  constructor({ every = 0.1, keep = 240, most = Infinity, gap = Infinity, keyEvery = 120 }: RecorderOptions = {}) {
    this.every = every
    this.keep = keep
    this.most = most
    this.gap = gap
    this.keyEvery = keyEvery
  }

  get length() {
    return this.frames.length
  }
  /** The first and the last moment kept; null while nothing is. */
  get span(): { from: number; to: number } | null {
    return this.frames.length ? { from: this.frames[0].at, to: this.frames[this.frames.length - 1].at } : null
  }

  clear() {
    this.frames = []
    this.last = null
    this.sinceKey = 0
    this.days = 0
    this.held = null
  }

  /** Whether a frame is due at this clock. Cheap, to ask every frame drawn. */
  due(clock: number) {
    if (!this.frames.length) return true
    const at = clock + this.days
    const { at: last } = this.frames[this.frames.length - 1]
    return at >= last + this.every - 1e-9 || at < last - DAY / 2
  }

  /** Takes the state at this clock. A clock put back by less than half a day has no place in the record and is passed over. */
  take(clock: number, state: Json) {
    const end = this.frames[this.frames.length - 1]
    if (end && clock + this.days < end.at - DAY / 2) this.days += DAY
    const at = clock + this.days
    if (end && at <= end.at) return
    if (!end || ++this.sinceKey >= this.keyEvery) {
      this.frames.push({ at, state })
      this.sinceKey = 0
    } else this.frames.push({ at, patch: diff(this.last, state) })
    this.last = state
    this.trim(at - this.keep)
  }

  /** Lets go of what is older than `before`, a key frame's stretch at a time: what follows a key frame needs it. */
  private trim(before: number) {
    let cut = 0
    const over = this.frames.length - this.most
    for (let i = 1; i < this.frames.length && (this.frames[i].at <= before || i <= over); i++) if ('state' in this.frames[i]) cut = i
    if (!cut) return
    this.frames.splice(0, cut)
    this.held = this.held && this.held.index >= cut ? { ...this.held, index: this.held.index - cut } : null
  }

  private stateOf(index: number): Json {
    if (this.held?.index === index) return this.held.state
    let from = index
    while ('patch' in this.frames[from]) from--
    let state: Json
    if (this.held && this.held.index < index && this.held.index >= from) {
      from = this.held.index
      state = this.held.state
    } else state = (this.frames[from] as { state: Json }).state
    for (let i = from + 1; i <= index; i++) {
      const frame = this.frames[i] as { patch: Patch | null }
      if (frame.patch) state = apply(state, frame.patch)
    }
    this.held = { index, state }
    return state
  }

  /** The world at a moment; the nearest there is where the moment is outside what is kept. Null while nothing is. */
  at(moment: number): Moment | null {
    const n = this.frames.length
    if (!n) return null
    let lo = 0
    let hi = n - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.frames[mid].at <= moment) lo = mid
      else hi = mid - 1
    }
    if (lo === n - 1 || moment <= this.frames[lo].at) return { state: this.stateOf(lo), next: null, k: 0 }
    const state = this.stateOf(lo)
    const after = this.frames[lo + 1]
    if (after.at - this.frames[lo].at > this.gap) return { state, next: null, k: 0, until: after.at }
    const next = 'state' in after ? after.state : after.patch ? apply(state, after.patch) : state
    return { state, next, k: (moment - this.frames[lo].at) / (after.at - this.frames[lo].at) }
  }

  /** The recording as a file's content. */
  save(domain: string, past?: Json): RecordingFile {
    return { waretrack: 'recording', version: 1, domain, frames: this.frames, ...(past === undefined ? {} : { past }) }
  }

  /** A recording read back from a file; throws, in words, what is wrong with one that cannot be shown. */
  static open(value: unknown, domain: string): Recorder {
    const file = value as RecordingFile
    if (!isObject(value) || file.waretrack !== 'recording' || !Array.isArray(file.frames)) throw new Error('not a recording')
    if (file.version !== 1) throw new Error(`a recording of version ${String(file.version)}`)
    if (file.domain !== domain) throw new Error(`a recording of "${file.domain}"`)
    const out = new Recorder({ keep: Infinity })
    let at = -Infinity
    for (const frame of file.frames) {
      if (!isObject(frame) || typeof frame.at !== 'number' || !(frame.at > at) || !('state' in frame || 'patch' in frame)) throw new Error('a damaged recording')
      if (!out.frames.length && !('state' in frame)) throw new Error('a recording without a beginning')
      at = frame.at
      out.frames.push(frame as Frame)
    }
    if (!out.frames.length) throw new Error('an empty recording')
    return out
  }
}
