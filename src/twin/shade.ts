import { boxOf, type Point } from './outline'
import type { Relief } from './relief'

/**
 * What stands in the way of light: outlines that stand up from the ground, and lines of sight through them. It answers
 * whether the sun reaches a point and what a pointer points at, for tens of thousands of buildings at a time.
 */
export interface Block {
  outline: readonly Point[]
  holes?: readonly (readonly Point[])[]
  height: number
  foot?: number
  /** How high the ground is that both are told from: 0, without one. */
  ground?: number
}
/** How high its roof is. */
export const topOf = ({ ground = 0, height }: Block) => ground + height
/** How high its floor is; one that stands on the ground goes on down into it, as deep as that slopes. */
const floorOf = ({ ground = 0, foot = 0 }: Block) => (foot > 0 ? ground + foot : -Infinity)
export interface Hit {
  /** How far along the line, in its own lengths. */
  t: number
  /** Which block, by its place in the list; -1, one of those given beside it. */
  index: number
  /** Met from above rather than from the side. */
  roof: boolean
}
type Vec = readonly [number, number, number]

/** Side of a square of the grid the blocks are found by, in metres. */
const CELL = 40

/** Where along a line, on the ground, it crosses a block's outline: pairs of in and out, first to last. */
function crossings({ outline, holes = [] }: Block, ox: number, oz: number, dx: number, dz: number): number[] {
  const met: number[] = []
  for (const ring of [outline, ...holes]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j]
      const [ex, ez] = [ring[i][0] - ax, ring[i][1] - az]
      const across = dx * ez - dz * ex
      if (across === 0) continue
      const [px, pz] = [ax - ox, az - oz]
      const along = (px * dz - pz * dx) / across
      // The corner two sides share belongs to one of them.
      if (along < 0 || along >= 1) continue
      met.push((px * ez - pz * ex) / across)
    }
  }
  return met.sort((a, b) => a - b)
}

/** Where a line first meets one block, between `from` and `to` of its lengths; null where it does not. */
export function meet(block: Block, [ox, oy, oz]: Vec, [dx, dy, dz]: Vec, from: number, to: number): Omit<Hit, 'index'> | null {
  const [height, foot] = [topOf(block), floorOf(block)]
  const met = crossings(block, ox, oz, dx, dz)
  for (let i = 0; i + 1 < met.length; i += 2) {
    const [into, out] = [Math.max(from, met[i]), Math.min(to, met[i + 1])]
    if (into >= out) continue
    const y = oy + dy * into
    // It may set out from the very level of the roof, where nothing higher was in its way.
    if (dy < 0 && into > met[i] && Math.abs(y - height) < 1e-6) return { t: into, roof: true }
    if (y <= height && y >= foot) return { t: into, roof: false }
    // Over it as it comes, or under its foot: it may still come down on its roof, or up against its floor.
    const level = y > height ? height : foot
    const t = dy === 0 ? Infinity : (level - oy) / dy
    if (t > into && t < out) return { t, roof: y > height }
  }
  return null
}

export class Shade {
  readonly blocks: readonly Block[]
  /** The ground they stand on; level at 0, without one. */
  readonly land: Relief | null
  /** The highest of them: no line above it meets any. */
  readonly top: number
  private readonly cells = new Map<number, number[]>()
  private readonly seen: Uint32Array
  private round = 0

  constructor(blocks: readonly Block[], land: Relief | null = null) {
    this.blocks = blocks
    this.land = land
    this.top = blocks.reduce((most, b) => Math.max(most, topOf(b)), land ? -Infinity : 0)
    this.seen = new Uint32Array(blocks.length)
    blocks.forEach(({ outline }, i) => {
      const { middle, size } = boxOf(outline)
      for (let cx = Math.floor((middle[0] - size[0] / 2) / CELL); cx <= Math.floor((middle[0] + size[0] / 2) / CELL); cx++)
        for (let cz = Math.floor((middle[1] - size[1] / 2) / CELL); cz <= Math.floor((middle[1] + size[1] / 2) / CELL); cz++) {
          const key = Shade.key(cx, cz)
          const cell = this.cells.get(key)
          if (cell) cell.push(i)
          else this.cells.set(key, [i])
        }
    })
  }
  private static key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768)

  /** The blocks over a point of the ground. */
  over(x: number, z: number): number[] {
    return (this.cells.get(Shade.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).filter((i) => crossings(this.blocks[i], x, z, 1, 0).filter((t) => t > 0).length % 2 === 1)
  }

  /** Which of the blocks a line from a point first meets, `beside` what stands here too: a building that is being tried out. */
  cast(from: Vec, way: Vec, reach = Infinity, beside: readonly Block[] = []): Hit | null {
    let best: Hit | null = null
    const [ox, oy, oz] = from
    const [dx, dy, dz] = way
    for (const block of beside) {
      const hit = meet(block, from, way, 1e-6, best?.t ?? reach)
      if (hit) best = { ...hit, index: -1 }
    }
    // Past where it leaves the highest roof below it, or meets the ground, there is nothing for it to meet.
    const end = Math.min(reach, dy > 0 ? (this.top - oy) / dy : dy < 0 ? ((this.land?.low ?? 0) - oy) / dy : Infinity)
    const start = dy < 0 && oy > this.top ? (this.top - oy) / dy : 0
    const flat = Math.hypot(dx, dz)
    if (flat < 1e-9 || end <= start) return best
    if (!Number.isFinite(end)) return best
    const round = ++this.round
    // From square to square of the grid, as the line goes over them.
    let [x, z] = [ox + dx * start, oz + dz * start]
    let [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)]
    const [sx, sz] = [dx > 0 ? 1 : -1, dz > 0 ? 1 : -1]
    const next = (o: number, d: number, c: number, s: number) => (d === 0 ? Infinity : ((c + (s > 0 ? 1 : 0)) * CELL - o) / d)
    let t = start
    while (t <= Math.min(end, best?.t ?? Infinity)) {
      for (const i of this.cells.get(Shade.key(cx, cz)) ?? []) {
        if (this.seen[i] === round) continue
        this.seen[i] = round
        const hit = meet(this.blocks[i], from, way, Math.max(start, 1e-6), Math.min(end, best?.t ?? Infinity))
        if (hit) best = { ...hit, index: i }
      }
      const [tx, tz] = [next(ox, dx, cx, sx), next(oz, dz, cz, sz)]
      if (tx < tz) {
        cx += sx
        t = tx
      } else {
        cz += sz
        t = tz
      }
    }
    return best
  }

  /** Whether the sun, `way` from here, reaches a point: over the hills and past the blocks. */
  reaches(from: Vec, way: Vec, beside: readonly Block[] = []): boolean {
    return way[1] > 0 && !this.land?.hides(from, way) && this.cast(from, way, Infinity, beside) === null
  }
}
