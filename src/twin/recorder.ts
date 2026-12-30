/**
 * The past of a world, kept as it goes by.
 *
 * A world hands over its state now and then, as plain JSON; what is kept is every so often the whole of it (a key
 * frame) and in between only what changed. Any moment that is still kept can then be put together again: the state at
 * or before it, the one after it, and how far between the two it lies, for a world to show itself there
 * (`Domain.recording.restore`). Nothing here knows what the state means, so every domain is recorded the same way.
 *
 * Nearly all that changes in an operation is numbers, and mostly the same ones from frame to frame. So the numbers of a
 * frame are kept in two arrays beside a list of whose they are (`Packed`), which frames that change the same ones share:
 * a tenth of the memory that an object for each change takes, and nothing for a garbage collector to look through.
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

/** The keys that lead to a place in a state, from the top; an item of a list by its number. */
export type Path = readonly string[]

function valueAt(state: Json | undefined, path: Path, from = 0): Json | undefined {
  for (let i = from; i < path.length; i++) {
    if (typeof state !== 'object' || state === null || !Object.hasOwn(state, path[i])) return undefined
    state = (state as Record<string, Json>)[path[i]]
  }
  return state
}
/** What stands at a path after a change, given what stood there. A path to a whole object is not followed into its parts. */
function changedAt(was: Json | undefined, patch: Patch, path: Path): Json | undefined {
  let change: Patch | undefined = patch
  for (let i = 0; i < path.length; i++) {
    if ('v' in change) return valueAt(change.v, path, i)
    if (change.x?.includes(path[i])) return undefined
    change = Object.hasOwn(change.k, path[i]) ? change.k[path[i]] : undefined
    if (!change) return was
  }
  return 'v' in change ? change.v : was
}

/** Where in a state a number stands: the way there is up through its parents. */
interface Spot {
  id: number
  key: string
  parent: Spot | null
  /** Null for one that is a number and no more. */
  kids: Map<string, Spot> | null
  /** Has had a value that `SCALE` cannot hold: kept as a double from then on, so that frames go on sharing their lists. */
  fine: boolean
}

/** The changes of one frame: numbers that took another's place, by the spots they stand at, and all other changes. */
interface Packed {
  /** Those with up to four decimals, as whole numbers of `1 / SCALE`. */
  at4: Uint32Array
  in4: Int32Array
  at8: Uint32Array
  in8: Float64Array
  rest: Patch | null
}
/** Four decimals: what a sensor says fits in four bytes this way, exactly. */
const SCALE = 1e4
const NONE = new Uint32Array(0)

type Frame = { at: number; state: Json } | { at: number; packed: Packed }

/** Every place a number has stood at in the frames that are kept, and for a while after (`Recorder.tidy`). */
class Spots {
  readonly root: Spot = { id: 0, key: '', parent: null, kids: null, fine: false }
  readonly list: Spot[] = [this.root]
  under(parent: Spot, key: string): Spot {
    const kids = (parent.kids ??= new Map())
    let spot = kids.get(key)
    if (!spot) {
      kids.set(key, (spot = { id: this.list.length, key, parent, kids: null, fine: false }))
      this.list.push(spot)
    }
    return spot
  }
  /** The id of the spot a path leads to; undefined where no number that changed has stood. */
  find(path: Path): number | undefined {
    let spot: Spot | undefined = this.root
    for (const key of path) spot = spot?.kids?.get(key)
    return spot?.id
  }

  /** The change that makes `b` of `a`. `before`: the frame before it, whose lists are used again where they are the same. */
  pack(a: Json, b: Json, before: Packed | null): Packed {
    const at4: number[] = []
    const in4: number[] = []
    const at8: number[] = []
    const in8: number[] = []
    const walk = (from: Json, to: Json, spot: Spot): Patch | null => {
      if (from === to) return null
      if (typeof from === 'number' && typeof to === 'number') {
        const whole = Math.round(to * SCALE)
        if (!spot.fine && whole / SCALE === to && whole === (whole | 0)) {
          at4.push(spot.id)
          in4.push(whole)
        } else {
          spot.fine = true
          at8.push(spot.id)
          in8.push(to)
        }
        return null
      }
      const lists = Array.isArray(from) && Array.isArray(to) && from.length === to.length
      if (!lists && !(isObject(from) && isObject(to))) return { v: to }
      const [was, is] = [from as Record<string, Json>, to as Record<string, Json>]
      let k: Record<string, Patch> | null = null
      for (const key in is) {
        const value = is[key]
        if (was[key] === value && Object.hasOwn(was, key)) continue
        const change = Object.hasOwn(was, key) ? walk(was[key], value, this.under(spot, key)) : { v: value }
        if (change) (k ??= {})[key] = change
      }
      const x = lists ? [] : Object.keys(was).filter((key) => !Object.hasOwn(is, key))
      return x.length ? { k: k ?? {}, x } : k && { k }
    }
    const rest = walk(a, b, this.root)
    return { at4: listOf(at4, before?.at4), in4: Int32Array.from(in4), at8: listOf(at8, before?.at8), in8: Float64Array.from(in8), rest }
  }

  /** A state with a frame's changes made; what did not change is shared with the state before. */
  unpack(state: Json, { at4, in4, at8, in8, rest }: Packed): Json {
    const made = new Map<Spot, { k: Record<string, Patch> }>()
    const under = (spot: Spot): { k: Record<string, Patch> } => {
      let patch = made.get(spot)
      if (!patch) {
        made.set(spot, (patch = { k: {} }))
        if (spot.parent) under(spot.parent).k[spot.key] = patch
      }
      return patch
    }
    const put = (id: number, v: number) => {
      const spot = this.list[id]
      if (spot.parent) under(spot.parent).k[spot.key] = { v }
      else state = v
    }
    for (let i = 0; i < at4.length; i++) put(at4[i], in4[i] / SCALE)
    for (let i = 0; i < at8.length; i++) put(at8[i], in8[i])
    const numbers = made.get(this.root)
    if (numbers) state = apply(state, numbers)
    return rest ? apply(state, rest) : state
  }
}
const same = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
const listOf = (ids: number[], before: Uint32Array | undefined) => (before && same(ids, before) ? before : ids.length ? Uint32Array.from(ids) : NONE)

/** About how many bytes a spot takes, and how many there may be before anyone looks which are still used. */
const SPOT = 120
const FEW_SPOTS = 1000

/** About how many bytes a value takes as objects. */
function weigh(value: Json | Patch | undefined): number {
  if (typeof value !== 'object' || value === null) return 16
  let bytes = 32
  for (const part of Array.isArray(value) ? value : Object.values(value)) bytes += weigh(part as Json)
  return bytes
}
const bytesOf = (frame: Frame, before: Packed | null) => {
  if ('state' in frame) return weigh(frame.state)
  const { at4, in4, at8, in8, rest } = frame.packed
  // A list is counted with the first frame that has it.
  return 100 + in4.byteLength + in8.byteLength + (at4 === before?.at4 ? 0 : at4.byteLength) + (at8 === before?.at8 ? 0 : at8.byteLength) + (rest ? weigh(rest) : 0)
}

/** A frame as a file has it: whole; or `i`, the spots of its numbers (those of the frame before, where it is left out), `n`, the numbers, and `p`, the other changes. */
type FileFrame = { at: number; state: Json } | { at: number; i?: number[]; n?: number[]; p?: Patch }

/** A recording as a file. */
export interface RecordingFile {
  lindworm: 'recording'
  /** Version 1 had a `patch` in each frame that is not whole, and no `spots`; it is still read. */
  version: 2
  /** The domain it is of: another cannot show it. */
  domain: string
  /** Where numbers stand in a state, from number 1 on: the number of the spot above it, and the key under that. */
  spots: [number, string][]
  frames: FileFrame[]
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
  /** Bytes they may take, about: past it the oldest go, so that a large world is remembered for less long and nothing worse. */
  room?: number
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
/** What a page or a small server can spare. */
const ROOM = 256 * 1024 * 1024

export class Recorder {
  readonly every: number
  readonly keep: number
  readonly most: number
  readonly room: number
  gap: number
  private keyEvery: number
  private frames: Frame[] = []
  private spots = new Spots()
  /** How many spots there may be before it is looked which are still used. */
  private many = FEW_SPOTS
  /** About how many bytes each frame takes, and all of them. */
  private sizes: number[] = []
  private taken = 0
  /** The last state taken, to tell the next one's changes from. */
  private last: Json = null
  private sinceKey = 0
  private lists: Packed | null = null
  /** Added to the world's clock, for the days it has started again since the first frame. */
  private days = 0
  /** The state last put together, and of which frame: playing on from it takes one step. */
  private held: { index: number; state: Json } | null = null

  constructor({ every = 0.1, keep = 240, most = Infinity, room = ROOM, gap = Infinity, keyEvery = 120 }: RecorderOptions = {}) {
    this.every = every
    this.keep = keep
    this.most = most
    this.room = room
    this.gap = gap
    this.keyEvery = keyEvery
  }

  get length() {
    return this.frames.length
  }
  /** About how many bytes it takes. */
  get bytes() {
    return this.taken + this.spots.list.length * SPOT
  }
  /** The first and the last moment kept; null while nothing is. */
  get span(): { from: number; to: number } | null {
    return this.frames.length ? { from: this.frames[0].at, to: this.frames[this.frames.length - 1].at } : null
  }

  clear() {
    this.frames = []
    this.spots = new Spots()
    this.many = FEW_SPOTS
    this.sizes = []
    this.taken = 0
    this.last = null
    this.sinceKey = 0
    this.lists = null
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
    // The lists of the last frame that had any: a key frame in between changes nothing about whose numbers move.
    const before = this.lists
    if (!end || ++this.sinceKey >= this.keyEvery) {
      this.add({ at, state }, null)
      this.sinceKey = 0
    } else this.add({ at, packed: (this.lists = this.spots.pack(this.last, state, before)) }, before)
    this.last = state
    this.trim(at - this.keep)
    if (this.spots.list.length > this.many) this.tidy()
  }

  /**
   * Forgets the spots no frame has a number at any more: where things come and go under new names there would be ever more
   * of them. Done each time there are twice as many as were used the last time, so it costs next to nothing.
   */
  private tidy() {
    const old = this.spots
    const spots = new Spots()
    const moved = new Map<Spot, Spot>([[old.root, spots.root]])
    const move = (spot: Spot): Spot => {
      let to = moved.get(spot)
      if (!to) {
        moved.set(spot, (to = spots.under(move(spot.parent!), spot.key)))
        to.fine = spot.fine
      }
      return to
    }
    // Frames go on sharing their lists. Each is made anew and not changed: one may be on its way to a file.
    const lists = new Map<Uint32Array, Uint32Array>([[NONE, NONE]])
    const listed = (list: Uint32Array) => {
      let to = lists.get(list)
      if (!to) lists.set(list, (to = list.map((id) => move(old.list[id]).id)))
      return to
    }
    const packed = (p: Packed): Packed => ({ ...p, at4: listed(p.at4), at8: listed(p.at8) })
    this.frames = this.frames.map((frame) => ('state' in frame ? frame : { at: frame.at, packed: packed(frame.packed) }))
    if (this.lists) this.lists = packed(this.lists)
    this.spots = spots
    this.many = Math.max(FEW_SPOTS, spots.list.length * 2)
  }

  private add(frame: Frame, before: Packed | null) {
    this.frames.push(frame)
    const size = bytesOf(frame, before)
    this.sizes.push(size)
    this.taken += size
  }

  /** Lets go of what is older than `before`, a key frame's stretch at a time: what follows a key frame needs it. */
  private trim(before: number) {
    let cut = 0
    let freed = 0
    const over = this.frames.length - this.most
    for (let i = 1, passed = 0; i < this.frames.length; i++) {
      passed += this.sizes[i - 1]
      if (!(this.frames[i].at <= before || i <= over || this.bytes - freed > this.room)) break
      if (!('state' in this.frames[i])) continue
      cut = i
      freed = passed
    }
    if (!cut) return
    this.frames.splice(0, cut)
    this.sizes.splice(0, cut)
    this.taken -= freed
    this.held = this.held && this.held.index >= cut ? { ...this.held, index: this.held.index - cut } : null
  }

  private stateOf(index: number): Json {
    if (this.held?.index === index) return this.held.state
    let from = index
    while ('packed' in this.frames[from]) from--
    let state: Json
    if (this.held && this.held.index < index && this.held.index >= from) {
      from = this.held.index
      state = this.held.state
    } else state = (this.frames[from] as { state: Json }).state
    for (let i = from + 1; i <= index; i++) state = this.spots.unpack(state, (this.frames[i] as { packed: Packed }).packed)
    this.held = { index, state }
    return state
  }

  /** The world at a moment; the nearest there is where the moment is outside what is kept. Null while nothing is. */
  at(moment: number): Moment | null {
    const n = this.frames.length
    if (!n) return null
    const lo = this.indexAt(moment)
    if (lo === n - 1 || moment <= this.frames[lo].at) return { state: this.stateOf(lo), next: null, k: 0 }
    const state = this.stateOf(lo)
    const after = this.frames[lo + 1]
    if (after.at - this.frames[lo].at > this.gap) return { state, next: null, k: 0, until: after.at }
    const next = 'state' in after ? after.state : this.spots.unpack(state, after.packed)
    return { state, next, k: (moment - this.frames[lo].at) / (after.at - this.frames[lo].at) }
  }

  /** The last frame at or before a moment; the first where there is none. */
  private indexAt(moment: number) {
    let lo = 0
    let hi = this.frames.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.frames[mid].at <= moment) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  /**
   * What stood at a few places in the state, frame by frame from one moment to another, without putting whole states
   * together: a thing's way through the last hour costs next to nothing, however large its world is. The list handed
   * to `each` is used again for the next frame.
   */
  read(paths: readonly Path[], from: number, to: number, each: (at: number, values: readonly (Json | undefined)[]) => void) {
    for (const { at, values } of this.reading(paths, from, to)) each(at, values)
  }
  /** The same, a frame each time it is asked: for so much that it is read over many drawn frames. It is of what is kept now. */
  *reading(paths: readonly Path[], from: number, to: number): Generator<{ at: number; values: readonly (Json | undefined)[] }> {
    if (!this.frames.length) return
    let start = this.indexAt(from)
    const first = this.frames[start].at
    while ('packed' in this.frames[start]) start--
    const frames = this.frames.slice(start)
    const values: (Json | undefined)[] = paths.map(() => undefined)
    // Whose numbers are asked for, by spot: one more than their place in `asked`.
    const asked: number[][] = []
    const slots = new Int32Array(this.spots.list.length)
    paths.forEach((path, p) => {
      const id = this.spots.find(path)
      if (id === undefined) return
      if (!slots[id]) slots[id] = asked.push([])
      asked[slots[id] - 1].push(p)
    })
    /** Where in a list those stand, and which they are: found once for all the frames in a row that share it. */
    const finder = () => {
      let known: Uint32Array | null = null
      let found: number[] = []
      return (list: Uint32Array) => {
        if (list === known) return found
        known = list
        found = []
        for (let n = 0; n < list.length; n++) if (slots[list[n]]) for (const p of asked[slots[list[n]] - 1]) found.push(n, p)
        return found
      }
    }
    const [among4, among8] = [finder(), finder()]
    for (const frame of frames) {
      if (frame.at > to) return
      if ('state' in frame) paths.forEach((path, p) => (values[p] = valueAt(frame.state, path)))
      else {
        const { at4, in4, at8, in8, rest } = frame.packed
        const four = among4(at4)
        for (let i = 0; i < four.length; i += 2) values[four[i + 1]] = in4[four[i]] / SCALE
        const eight = among8(at8)
        for (let i = 0; i < eight.length; i += 2) values[eight[i + 1]] = in8[eight[i]]
        if (rest) paths.forEach((path, p) => (values[p] = changedAt(values[p], rest, path)))
      }
      if (frame.at >= first) yield { at: frame.at, values }
    }
  }

  /** Every key there has been under a path in what is kept: also of what has left since. */
  keysUnder(path: Path): string[] {
    const keys = new Set<string>()
    const add = (value: Json | undefined) => {
      if (isObject(value)) for (const key of Object.keys(value)) keys.add(key)
    }
    for (const frame of this.frames) {
      if ('state' in frame) {
        add(valueAt(frame.state, path))
        continue
      }
      let change: Patch | null | undefined = frame.packed.rest
      for (let i = 0; i <= path.length && change; i++) {
        if ('v' in change) add(valueAt(change.v, path, i))
        else if (i === path.length) for (const key of Object.keys(change.k)) keys.add(key)
        change = 'v' in change || i === path.length || !Object.hasOwn(change.k, path[i]) ? null : change.k[path[i]]
      }
    }
    return [...keys]
  }

  private *fileFrames(frames: readonly Frame[]): Generator<FileFrame> {
    let before: Packed | null = null
    for (const frame of frames) {
      if ('state' in frame) {
        yield frame
        continue
      }
      const { at4, in4, at8, in8, rest } = frame.packed
      const known = before && before.at4 === at4 && before.at8 === at8
      const n = [...Array.from(in4, (v) => v / SCALE), ...in8]
      yield { at: frame.at, ...(known ? {} : { i: [...at4, ...at8] }), ...(n.length ? { n } : {}), ...(rest ? { p: rest } : {}) }
      before = frame.packed
    }
  }
  private fileHead(domain: string, past?: Json): Omit<RecordingFile, 'frames'> {
    return { lindworm: 'recording', version: 2, domain, spots: this.spots.list.slice(1).map((s) => [s.parent!.id, s.key]), ...(past === undefined ? {} : { past }) }
  }
  /** The recording as a file's content. */
  save(domain: string, past?: Json): RecordingFile {
    return { ...this.fileHead(domain, past), frames: [...this.fileFrames(this.frames)] }
  }
  /** The same as JSON, a frame at a time: a day of a large world is more than one string can hold. */
  write(domain: string, past?: Json): Iterable<string> {
    // As it is now: more may be taken while it is on its way.
    const frames = this.fileFrames(this.frames.slice())
    const head = JSON.stringify(this.fileHead(domain, past)).slice(0, -1)
    return (function* () {
      yield `${head},"frames":[`
      let first = true
      for (const frame of frames) {
        yield `${first ? '' : ',\n'}${JSON.stringify(frame)}`
        first = false
      }
      yield ']}'
    })()
  }

  /** A recording read back from a file; throws, in words, what is wrong with one that cannot be shown. */
  static open(value: unknown, domain: string): Recorder {
    const file = value as RecordingFile
    // A file saved before the program had this name says `waretrack`.
    if (!isObject(value) || (file.lindworm ?? value.waretrack) !== 'recording' || !Array.isArray(file.frames)) throw new Error('not a recording')
    const version = file.version as number
    if (version !== 1 && version !== 2) throw new Error(`a recording of version ${String(file.version)}`)
    if (file.domain !== domain) throw new Error(`a recording of "${file.domain}"`)
    const damaged = () => new Error('a damaged recording')
    const out = new Recorder({ keep: Infinity, room: Infinity })
    const { spots } = out
    if (version === 2) {
      if (!Array.isArray(file.spots)) throw damaged()
      for (const spot of file.spots as unknown[]) {
        const [parent, key] = Array.isArray(spot) ? spot : []
        if (!Number.isInteger(parent) || !spots.list[parent] || typeof key !== 'string' || spots.list[parent].kids?.has(key)) throw damaged()
        spots.under(spots.list[parent], key)
      }
    }
    let at = -Infinity
    let lists: Uint32Array = NONE
    for (const frame of file.frames as (FileFrame & { patch?: Patch | null })[]) {
      if (!isObject(frame) || typeof frame.at !== 'number' || !(frame.at > at)) throw damaged()
      if (!out.frames.length && !('state' in frame)) throw new Error('a recording without a beginning')
      at = frame.at
      if ('state' in frame) {
        out.add({ at, state: frame.state }, null)
        continue
      }
      if (version === 1) {
        if (!('patch' in frame)) throw damaged()
        out.add({ at, packed: { at4: NONE, in4: new Int32Array(0), at8: NONE, in8: new Float64Array(0), rest: frame.patch ?? null } }, null)
        continue
      }
      const { i, n = [], p = null } = frame
      if (i !== undefined) {
        if (!Array.isArray(i) || !i.every((id) => Number.isInteger(id) && spots.list[id])) throw damaged()
        lists = Uint32Array.from(i)
      }
      if (!Array.isArray(n) || n.length !== lists.length || !n.every(Number.isFinite)) throw damaged()
      out.add({ at, packed: { at4: NONE, in4: new Int32Array(0), at8: lists, in8: Float64Array.from(n), rest: p } }, null)
    }
    if (!out.frames.length) throw new Error('an empty recording')
    return out
  }
}
