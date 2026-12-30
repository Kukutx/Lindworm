import type { Point } from './outline'
import { meet, type Block, type Shade } from './shade'
import { daylight, momentOf, sunAt, sunWay, type Day } from './sun'
import type { Anchor } from './town'

/** How long the sun reaches a point over a day, and what a building that is not there yet would take of it. */

/** Minutes between two looks at the sun. */
export const LOOK = 5
type Vec = readonly [number, number, number]

export interface Daily {
  /** When the sun comes up and goes down, in minutes past midnight; null where it does not that day. */
  rise: number | null
  set: number | null
  /** The way to the sun at each look, and when that is; from one edge of the horizon to the other. */
  looks: { minutes: number; way: Vec }[]
}

/** The sun's way over one day. */
export function daily(day: Day, anchor: Anchor): Daily {
  const light = daylight(day, anchor)
  const looks: Daily['looks'] = []
  for (let minutes = LOOK / 2; minutes < 1440; minutes += LOOK) {
    const sun = sunAt(momentOf(day, minutes, anchor.at), anchor.at)
    if (sun.altitude > 0) looks.push({ minutes, way: sunWay(sun, anchor.north) })
  }
  return { rise: light?.rise ?? null, set: light?.set ?? null, looks }
}

/** Whether the sun reaches a point at each look. */
export const litAt = (shade: Shade, from: Vec, { looks }: Daily, beside: readonly Block[] = []): boolean[] => looks.map(({ way }) => shade.reaches(from, way, beside))

export const hoursOf = (lit: readonly boolean[]) => (lit.filter(Boolean).length * LOOK) / 60

/** The stretches of a day in which it is reached, from and to in minutes past midnight. */
export function stretches({ looks }: Daily, lit: readonly boolean[]): [number, number][] {
  const out: [number, number][] = []
  lit.forEach((on, i) => {
    if (!on) return
    const [from, to] = [looks[i].minutes - LOOK / 2, looks[i].minutes + LOOK / 2]
    const last = out[out.length - 1]
    if (last && from - last[1] < 1e-6) last[1] = to
    else out.push([from, to])
  })
  return out
}

/** A plain building, as one is tried out: where its middle stands, its width, depth and height, and degrees it is turned by. */
export interface Trial {
  x: number
  z: number
  width: number
  depth: number
  height: number
  turn: number
}
export function blockOf({ x, z, width, depth, height, turn }: Trial): Block {
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)]
  const corner = (i: number, k: number): Point => [x + ((i * width) / 2) * cos + ((k * depth) / 2) * sin, z - ((i * width) / 2) * sin + ((k * depth) / 2) * cos]
  return { outline: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], height }
}

/**
 * Hours of sun on the ground over a square of it, cell by cell: worked out a little at a time, coarse first, so that a
 * view stays at its frame rate and shows something at once. What stands there is looked at once; a building that is
 * tried out is then a matter of moments, wherever it is put.
 */
export class SunMap {
  readonly size: number
  readonly cell: number
  readonly middle: Point
  /** Hours for each cell, row by row; NaN where a building stands, or while it is not known. */
  readonly hours: Float32Array
  /** And the hours of them a tried building takes away. */
  readonly taken: Float32Array
  private readonly shade: Shade
  private readonly day: Daily
  private readonly lit: Uint8Array
  private readonly order: Uint32Array
  private readonly seen: Uint8Array
  private next = 0

  constructor(shade: Shade, day: Daily, middle: Point, size = 96, cell = 4) {
    this.size = size
    this.cell = cell
    this.middle = middle
    this.shade = shade
    this.day = day
    this.hours = new Float32Array(size * size).fill(NaN)
    this.taken = new Float32Array(size * size)
    this.lit = new Uint8Array(size * size * day.looks.length)
    this.seen = new Uint8Array(size * size)
    // Every eighth cell of every eighth row first, then those between.
    const cells = Array.from({ length: size * size }, (_, i) => i)
    const rank = (i: number) => {
      const both = (i % size) | Math.floor(i / size)
      return both % 8 === 0 ? 0 : both % 4 === 0 ? 1 : both % 2 === 0 ? 2 : 3
    }
    this.order = new Uint32Array(cells.map((i) => [rank(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i))
  }

  get done() {
    return this.next >= this.order.length
  }
  /** 0 to 1. */
  get share() {
    return this.next / this.order.length
  }
  at(i: number): Point {
    const half = (this.size - 1) / 2
    return [this.middle[0] + ((i % this.size) - half) * this.cell, this.middle[1] + (Math.floor(i / this.size) - half) * this.cell]
  }

  /** The cell whose figure is shown for one: its own, or a coarser one's until it has been looked at. */
  standsFor(i: number): number {
    const [column, row] = [i % this.size, Math.floor(i / this.size)]
    for (const step of [1, 2, 4, 8]) {
      const from = (row - (row % step)) * this.size + column - (column % step)
      if (this.seen[from]) return from
    }
    return i
  }

  /** Goes on for so many ms. Says whether there was anything to do. */
  work(ms: number, now: () => number = () => performance.now()): boolean {
    if (this.done) return false
    const until = now() + ms
    const { looks } = this.day
    while (!this.done && now() < until) {
      const i = this.order[this.next++]
      this.seen[i] = 1
      const [x, z] = this.at(i)
      if (this.shade.over(x, z).length) continue
      let n = 0
      for (let k = 0; k < looks.length; k++) {
        const lit = this.shade.reaches([x, 0.1, z], looks[k].way)
        this.lit[i * looks.length + k] = lit ? 1 : 0
        if (lit) n++
      }
      this.hours[i] = (n * LOOK) / 60
    }
    return true
  }

  /** Works out what a building takes away of what is known so far; nothing, without one. */
  try(trial: Trial | null) {
    this.taken.fill(0)
    if (!trial) return
    const { looks } = this.day
    const block = blockOf(trial)
    const reach = Math.hypot(trial.width, trial.depth) / 2
    for (let i = 0; i < this.hours.length; i++) {
      if (!(this.hours[i] > 0)) continue
      const [x, z] = this.at(i)
      const [dx, dz] = [trial.x - x, trial.z - z]
      const far = Math.hypot(dx, dz)
      let n = 0
      for (let k = 0; k < looks.length; k++) {
        if (!this.lit[i * looks.length + k]) continue
        const { way } = looks[k]
        // Only what the sun stands behind, and low enough: most looks go past it.
        const flat = Math.hypot(way[0], way[2])
        if (Math.abs(dx * way[2] - dz * way[0]) > reach * flat || (dx * way[0] + dz * way[2] < 0 && far > reach) || (far - reach) * way[1] > trial.height * flat) continue
        if (meet(block, [x, 0.1, z], way, 0, Infinity)) n++
      }
      this.taken[i] = (n * LOOK) / 60
    }
  }
}
