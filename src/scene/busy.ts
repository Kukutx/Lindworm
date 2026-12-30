/**
 * Where it has been busy: the ground in squares, and for each how often something came through it and for how many minutes
 * something was in it. Told one frame after another where each thing was; knows nothing of recordings or of a screen.
 */

/** A piece of ground, in metres. */
export interface Area {
  x0: number
  z0: number
  x1: number
  z1: number
}
export interface Spot {
  x: number
  z: number
  /** Metres above the ground, where it is not on it. */
  y?: number
}
/** Where one thing was, what it is, and how much ground it takes across. The way between two of another `run` is none. */
interface Seen extends Spot {
  run: string
  kind: string
  wide: number
}
export type Measure = 'passes' | 'minutes'
type Counts = Record<Measure, Float32Array>

/** Squares along the longer side, at most, and the smallest there are: finer than a person says nothing. */
const MOST = 640
const FINEST = 0.6
/** Squares across that the narrowest thing takes: a line of single ones is a flight of stairs. */
const LEAST = 2.5
/** How many times its own width something has gone before it can come through a square once more, and has not stood on its edge. */
const BACK = 2
/** The most steps between two frames: farther apart it was not driving there. */
const STEPS = 2000

/** Squares remembered of one thing before it is looked which it has left. */
const MANY = 200

/** What is remembered of one thing from frame to frame. */
interface Mover {
  at: number
  seen: Seen
  /** The metres it has gone, and the squares it is on or was a moment ago, with how far it had gone when last on each. */
  gone: number
  on: Map<number, number>
}

const inside = ({ x, z }: Spot, { x0, z0, x1, z1 }: Area) => x >= x0 && x <= x1 && z >= z0 && z <= z1

export class BusyGround {
  readonly area: Area
  readonly cell: number
  readonly across: number
  readonly down: number
  /** How high the ground is that was driven on in each square, by the lowest that came by; endless, where nothing did. */
  readonly height: Float32Array
  private kinds = new Map<string, Counts>()
  private movers = new Map<number, Mover>()

  constructor(area: Area) {
    this.area = area
    const [w, d] = [area.x1 - area.x0, area.z1 - area.z0]
    this.cell = Math.max(FINEST, Math.max(w, d) / MOST)
    this.across = Math.max(1, Math.ceil(w / this.cell))
    this.down = Math.max(1, Math.ceil(d / this.cell))
    this.height = new Float32Array(this.across * this.down).fill(Infinity)
  }

  /** The kinds there is a figure of, those on the most squares first: what stood all the time took minutes and came through nowhere. */
  kindsOf(what: Measure): string[] {
    const on = (counts: Counts) => counts[what].reduce((n, v) => n + (v > 0 ? 1 : 0), 0)
    return [...this.kinds].map(([kind, counts]) => ({ kind, n: on(counts) })).filter(({ n }) => n).sort((a, b) => b.n - a.n).map(({ kind }) => kind)
  }

  /**
   * Where a thing was at a moment; null while that is not known. `corners`: those it went round since the last time.
   * `gap`: minutes past which the way in between is not known.
   */
  take(thing: number, at: number, seen: Seen | null, gap: number, corners: () => readonly Spot[] = () => []) {
    const before = this.movers.get(thing)
    if (!seen) return void this.movers.delete(thing)
    if (!before || before.seen.run !== seen.run || at - before.at > gap) {
      const on = new Map<number, number>()
      // Where it is first seen it may have stood for long: that is no coming through.
      this.under(seen, seen.wide, (c) => on.set(c, 0))
      this.movers.set(thing, { at, seen, on, gone: 0 })
      return
    }
    const counts = this.of(seen.kind)
    const back = BACK * Math.max(seen.wide, this.cell)
    const way = this.way([before.seen, ...corners(), seen])
    const share = (at - before.at) / way.length
    let from: Spot = before.seen
    for (const p of way) {
      before.gone += Math.hypot(p.x - from.x, p.z - from.z)
      from = p
      this.under(p, seen.wide, (c) => {
        const last = before.on.get(c)
        if (last === undefined || before.gone - last > back) counts.passes[c]++
        counts.minutes[c] += share
        this.height[c] = Math.min(this.height[c], p.y ?? 0)
        before.on.set(c, before.gone)
      })
    }
    if (before.on.size > MANY) for (const [c, last] of before.on) if (before.gone - last > back) before.on.delete(c)
    before.at = at
    before.seen = seen
  }

  /** The figures of one kind, or of all together. */
  sum(what: Measure, kind: string | null): Float32Array {
    if (kind !== null) return this.kinds.get(kind)?.[what] ?? new Float32Array(this.across * this.down)
    const out = new Float32Array(this.across * this.down)
    for (const counts of this.kinds.values()) counts[what].forEach((v, c) => void (out[c] += v))
    return out
  }

  /** The figure at which a colour is at its strongest: a few squares far above all others would leave the rest pale. */
  strongest(values: Float32Array, within: Area = this.area): number {
    const some = values.filter((v, c) => v > 0 && inside(this.middle(c), within)).sort()
    return some.length ? some[Math.floor((some.length - 1) * 0.98)] : 0
  }

  /** The squares of a part of the ground with the highest figures, well away from each other. */
  tops(values: Float32Array, within: Area = this.area, most = 3): (Spot & { value: number })[] {
    const apart = Math.max(6, this.cell * 6, Math.max(within.x1 - within.x0, within.z1 - within.z0) * 0.15)
    const out: (Spot & { value: number })[] = []
    while (out.length < most) {
      let best = -1
      for (let c = 0; c < values.length; c++) {
        if (!(values[c] > (best < 0 ? 0 : values[best]))) continue
        const p = this.middle(c)
        if (inside(p, within) && out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= apart)) best = c
      }
      if (best < 0) break
      out.push({ ...this.middle(best), value: values[best] })
    }
    return out
  }

  /**
   * The squares with a figure and those round them, as strips along the rows, each on the ground as high as it was driven on
   * there: a deck, or a storey, is not where the yard is. To a quarter of a metre, so that a slope is no strip a square.
   */
  strips(values: Float32Array): { row: number; from: number; to: number; y: number }[] {
    const out: { row: number; from: number; to: number; y: number }[] = []
    const { across, down, height } = this
    for (let row = 0; row < down; row++) {
      let open = null as (typeof out)[number] | null
      for (let column = 0; column < across; column++) {
        let [some, y] = [false, height[row * across + column]]
        const own = y < Infinity
        for (let z = Math.max(0, row - 1); z <= Math.min(down - 1, row + 1); z++)
          for (let x = Math.max(0, column - 1); x <= Math.min(across - 1, column + 1); x++) {
            const c = z * across + x
            if (!values[c]) continue
            some = true
            if (!own) y = Math.min(y, height[c])
          }
        y = Math.round(y * 4) / 4
        if (some && open?.y === y) open.to = column + 1
        else if (some) out.push((open = { row, from: column, to: column + 1, y }))
        else open = null
      }
    }
    return out
  }

  /** How high the ground is at a spot. */
  heightAt({ x, z }: Spot): number {
    const y = this.height[Math.floor((z - this.area.z0) / this.cell) * this.across + Math.floor((x - this.area.x0) / this.cell)]
    return y < Infinity ? y : 0
  }

  private middle = (c: number): Spot => ({ x: this.area.x0 + ((c % this.across) + 0.5) * this.cell, z: this.area.z0 + (Math.floor(c / this.across) + 0.5) * this.cell })

  private of(kind: string): Counts {
    let counts = this.kinds.get(kind)
    if (!counts) this.kinds.set(kind, (counts = { passes: new Float32Array(this.across * this.down), minutes: new Float32Array(this.across * this.down) }))
    return counts
  }

  /** The way through a few points in steps of half a square, without the first of them. */
  private way(points: readonly Spot[]): Spot[] {
    const out: Spot[] = []
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]]
      const n = Math.min(STEPS, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (this.cell / 2))))
      const [low, high] = [a.y ?? 0, b.y ?? 0]
      for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, y: low + ((high - low) * k) / n })
    }
    return out
  }

  /** The squares a thing stands on: those whose middle it covers, and the one its own middle is in. */
  private under(p: Spot, wide: number, each: (cell: number) => void) {
    const [x, z] = [(p.x - this.area.x0) / this.cell, (p.z - this.area.z0) / this.cell]
    if (!(x >= 0 && z >= 0 && x < this.across && z < this.down)) return
    const r = Math.max(LEAST, wide / this.cell) / 2
    const own = Math.floor(z) * this.across + Math.floor(x)
    each(own)
    for (let i = Math.max(0, Math.floor(z - r)); i <= Math.min(this.down - 1, Math.floor(z + r)); i++)
      for (let j = Math.max(0, Math.floor(x - r)); j <= Math.min(this.across - 1, Math.floor(x + r)); j++) {
        const c = i * this.across + j
        if (c !== own && Math.hypot(j + 0.5 - x, i + 0.5 - z) <= r) each(c)
      }
  }
}
