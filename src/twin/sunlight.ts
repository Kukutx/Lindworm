import { boxOf, type Point } from './outline'
import type { Relief } from './relief'
import { topOf, type Block, type Shade } from './shade'
import { daylight, momentOf, sunAt, sunWay, type Day } from './sun'
import type { Anchor } from './town'

/** How long the sun reaches a point over a day, and what a building that is not there yet would take of it. */

/** Minutes between two looks at the sun. */
export const LOOK = 5
/** How high over the ground a point is looked at from, in metres. */
const EYE = 0.1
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
export function blockOf({ x, z, width, depth, height, turn }: Trial, land?: Relief | null): Block {
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)]
  const corner = (i: number, k: number): Point => [x + ((i * width) / 2) * cos + ((k * depth) / 2) * sin, z - ((i * width) / 2) * sin + ((k * depth) / 2) * cos]
  return { outline: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], height, ...(land && { ground: land.at(x, z) }) }
}

/**
 * Hours of sun on the ground over a square of it, cell by cell. For each look at the sun the shadow of everything about is
 * laid over the square, which is what a line of sight from every cell would find, some hundred times as fast. The looks
 * come from all over the day, so that after a few of them the picture is there, and gets finer. What stands there is
 * looked at once; a building that is tried out is then a matter of moments, wherever it is put.
 */
export class SunMap {
  readonly size: number
  readonly cell: number
  readonly middle: Point
  /** Hours for each cell, row by row, as far as the looks so far tell; NaN where a building stands, or before the first. */
  readonly hours: Float32Array
  /** And the hours of them a tried building takes away. */
  readonly taken: Float32Array
  private readonly shade: Shade
  private readonly looks: Daily['looks']
  /** For each look, one after another, whether the sun reaches each cell. */
  private readonly lit: Uint8Array
  private readonly count: Uint16Array
  private readonly under: Uint8Array
  private readonly dark: Uint8Array
  /** The looks, in the order they are gone through. */
  private readonly order: number[]
  /** The box round each block: from, to, from, to. */
  private readonly boxes: Float64Array
  /** How high the lowest ground of it is. */
  private readonly low: number = 0
  private next = 0

  constructor(shade: Shade, day: Daily, middle: Point, size = 128, cell = 3) {
    this.size = size
    this.cell = cell
    this.middle = middle
    this.shade = shade
    this.looks = day.looks
    const cells = size * size
    this.hours = new Float32Array(cells).fill(NaN)
    this.taken = new Float32Array(cells)
    this.lit = new Uint8Array(cells * day.looks.length)
    this.count = new Uint16Array(cells)
    this.dark = new Uint8Array(cells)
    this.under = new Uint8Array(cells)
    for (let i = 0; i < cells; i++) this.under[i] = shade.over(...this.at(i)).length ? 1 : 0
    const { land } = shade
    if (land) {
      this.low = Infinity
      for (let i = 0; i < cells; i++) this.low = Math.min(this.low, land.at(...this.at(i)))
    }
    // Every sixteenth first, then those half way between, and so on.
    const rank = (k: number) => [16, 8, 4, 2, 1].findIndex((step) => k % step === 0)
    this.order = day.looks.map((_, k) => k).sort((a, b) => rank(a) - rank(b) || a - b)
    this.boxes = new Float64Array(shade.blocks.length * 4)
    shade.blocks.forEach(({ outline }, i) => {
      const box = boxOf(outline)
      this.boxes.set([box.middle[0] - box.size[0] / 2, box.middle[0] + box.size[0] / 2, box.middle[1] - box.size[1] / 2, box.middle[1] + box.size[1] / 2], i * 4)
    })
  }

  get done() {
    return this.next >= this.order.length
  }
  /** 0 to 1. */
  get share() {
    return this.order.length ? this.next / this.order.length : 1
  }
  at(i: number): Point {
    const half = (this.size - 1) / 2
    return [this.middle[0] + ((i % this.size) - half) * this.cell, this.middle[1] + (Math.floor(i / this.size) - half) * this.cell]
  }
  /** What so many of the looks so far are of the whole day, in hours. */
  private hoursIn = (n: number) => (((n / this.next) * this.order.length) * LOOK) / 60

  /** Goes on for so many ms, one look at least. Says whether there was anything to do. */
  work(ms: number, now: () => number = () => performance.now()): boolean {
    if (this.done) return false
    const until = now() + ms
    const { size, cell, lit, count, dark, under, boxes } = this
    const cells = size * size
    const { blocks } = this.shade
    const half = (size * cell) / 2
    const [x0, x1, z0, z1] = [this.middle[0] - half, this.middle[0] + half, this.middle[1] - half, this.middle[1] + half]
    do {
      const k = this.order[this.next++]
      const { way } = this.looks[k]
      const [sx, sz] = [-way[0] / way[1], -way[2] / way[1]]
      dark.fill(0)
      this.hills(way)
      for (let b = 0; b < blocks.length; b++) {
        // The shadow lies between the block and the block moved by its height: no part of it here, no more to do.
        const height = topOf(blocks[b]) - this.low
        if (height <= 0) continue
        const [dx, dz] = [sx * height, sz * height]
        const at = b * 4
        if (boxes[at] + Math.min(0, dx) > x1 || boxes[at + 1] + Math.max(0, dx) < x0 || boxes[at + 2] + Math.min(0, dz) > z1 || boxes[at + 3] + Math.max(0, dz) < z0) continue
        this.darken(blocks[b], sx, sz)
      }
      for (let i = 0, at = k * cells; i < cells; i++, at++) if (!dark[i] && !under[i]) count[i] += lit[at] = 1
    } while (!this.done && now() < until)
    for (let i = 0; i < cells; i++) if (!under[i]) this.hours[i] = this.hoursIn(count[i])
    return true
  }

  /** Works out what a building takes away of what is known so far; nothing, without one. */
  try(trial: Trial | null) {
    const { taken, dark, lit } = this
    taken.fill(0)
    if (!trial || !this.next) return
    const block = blockOf(trial, this.shade.land)
    for (const k of this.order.slice(0, this.next)) {
      const { way } = this.looks[k]
      dark.fill(0)
      this.darken(block, -way[0] / way[1], -way[2] / way[1], true)
      for (let i = 0, at = k * taken.length; i < taken.length; i++, at++) if (dark[i] && lit[at]) taken[i]++
    }
    for (let i = 0; i < taken.length; i++) if (taken[i]) taken[i] = this.hoursIn(taken[i])
  }

  /**
   * Marks the cells in a block's shadow, `sx` and `sz` metres of it for each metre of height. Upright walls shade what each
   * of their sides passes over on its way from the foot's shadow to the roof's; what stands off the ground, its floor too. `within`: the ground
   * it stands on as well, where that is not left out anyway.
   */
  private darken(block: Block, sx: number, sz: number, within = false) {
    if (this.shade.land) return this.fall(this.shade.land, block, sx, sz, within)
    const { outline, holes = [], height, foot = 0 } = block
    const { cell } = this
    const half = (this.size - 1) / 2
    // In cells, from the first one's middle; seen from as high over the ground as a point that is looked at.
    const [low, high] = [Math.max(0, foot - EYE), height - EYE]
    if (high <= 0) return
    const [ox, oz] = [half - this.middle[0] / cell, half - this.middle[1] / cell]
    const [ax, az, bx, bz] = [ox + (sx * low) / cell, oz + (sz * low) / cell, ox + (sx * high) / cell, oz + (sz * high) / cell]
    const rings = holes.length ? [outline, ...holes] : [outline]
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [px, pz, qx, qz] = [ring[j][0] / cell, ring[j][1] / cell, ring[i][0] / cell, ring[i][1] / cell]
        this.span([px + ax, qx + ax, qx + bx, px + bx], [pz + az, qz + az, qz + bz, pz + bz])
      }
    if (low > 0 || within) this.fill(rings, ax, az)
  }

  /**
   * As `darken`, where the ground is not level: the shadow of each corner falls on the ground where a line from it, away
   * from the sun, meets that. Between two corners it is taken as straight.
   */
  private fall(land: Relief, block: Block, sx: number, sz: number, within: boolean) {
    const { cell } = this
    const { outline, holes = [], ground = 0, foot = 0 } = block
    const half = (this.size - 1) / 2
    const [ox, oz] = [half - this.middle[0] / cell, half - this.middle[1] / cell]
    const way = [sx, -1, sz] as const
    /** How many metres further down what is over a point lands, seen from as high over the ground as a point that is looked at. */
    const down = ([x, z]: Point, y: number) => land.drop(x, y - EYE, z, sx, sz) ?? land.cast([x, y - EYE, z], way) ?? y - EYE - land.low
    const [low, high] = [ground + foot, topOf(block)]
    const rings = holes.length ? [outline, ...holes] : [outline]
    for (const ring of rings) {
      const met = ring.map((p): [Point, Point] => {
        const [from, to] = [foot > 0 ? down(p, low) : 0, down(p, high)]
        const at = (t: number): Point => [(p[0] + sx * t) / cell + ox, (p[1] + sz * t) / cell + oz]
        return [at(from), at(to)]
      })
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [[p, r], [q, s]] = [met[j], met[i]]
        this.span([p[0], q[0], s[0], r[0]], [p[1], q[1], s[1], r[1]])
      }
    }
    if (foot > 0 || within) {
      const t = foot > 0 ? down(boxOf(outline).middle, low) : 0
      this.fill(rings, ox + (sx * t) / cell, oz + (sz * t) / cell)
    }
  }

  /** Marks the cells that a hill keeps the sun from: how high the land rises that way is asked every few cells, and taken as even between. */
  private hills(way: Vec) {
    const { land } = this.shade
    if (!land) return
    const { size, dark } = this
    const APART = 8
    const many = Math.ceil((size - 1) / APART) + 1
    const steep = way[1] / Math.hypot(way[0], way[2])
    // Not less than a little under the sun, below which it matters to nobody.
    const rises = Float32Array.from({ length: many * many }, (_, n) => {
      const [x, z] = this.at(0)
      const at: Point = [x + (n % many) * APART * this.cell, z + Math.floor(n / many) * APART * this.cell]
      return land.rise([at[0], land.at(...at) + EYE, at[1]], way[0], way[2], steep - 0.5)
    })
    if (rises.every((r) => r < steep)) return
    for (let row = 0; row < size; row++)
      for (let column = 0; column < size; column++) {
        const [i, k] = [Math.floor(column / APART), Math.floor(row / APART)]
        const [u, v, n] = [column / APART - i, row / APART - k, k * many + i]
        const [a, b, c, d] = [rises[n], rises[Math.min(rises.length - 1, n + 1)], rises[Math.min(rises.length - 1, n + many)], rises[Math.min(rises.length - 1, n + many + 1)]]
        if ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v >= steep) dark[row * size + column] = 1
      }
  }

  /** Marks the cells whose middles lie in a convex shape of four corners. */
  private span(x: readonly number[], z: readonly number[]) {
    const { size, dark } = this
    const from = Math.max(0, Math.ceil(Math.min(z[0], z[1], z[2], z[3])))
    const to = Math.min(size - 1, Math.floor(Math.max(z[0], z[1], z[2], z[3])))
    for (let row = from; row <= to; row++) {
      let [left, right] = [Infinity, -Infinity]
      for (let i = 0, j = 3; i < 4; j = i++) {
        if (z[i] === z[j] ? z[i] !== row : (z[i] < row && z[j] < row) || (z[i] > row && z[j] > row)) continue
        const at = z[i] === z[j] ? x[i] : x[j] + ((row - z[j]) / (z[i] - z[j])) * (x[i] - x[j])
        if (at < left) left = at
        if (at > right) right = at
      }
      for (let column = Math.max(0, Math.ceil(left)); column <= Math.min(size - 1, right); column++) dark[row * size + column] = 1
    }
  }

  /** Marks the cells whose middles lie in an outline and not in its holes, moved by so many cells. */
  private fill(rings: readonly (readonly Point[])[], ox: number, oz: number) {
    const { size, cell, dark } = this
    for (let row = 0; row < size; row++) {
      const met: number[] = []
      for (const ring of rings)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [pz, qz] = [ring[j][1] / cell + oz, ring[i][1] / cell + oz]
          if (pz > row !== qz > row) met.push((ring[j][0] + ((row - pz) / (qz - pz)) * (ring[i][0] - ring[j][0])) / cell + ox)
        }
      met.sort((a, b) => a - b)
      for (let i = 0; i + 1 < met.length; i += 2) for (let column = Math.max(0, Math.ceil(met[i])); column <= Math.min(size - 1, met[i + 1]); column++) dark[row * size + column] = 1
    }
  }
}
