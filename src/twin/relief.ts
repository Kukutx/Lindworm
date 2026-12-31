import { planOf, type Anchor } from './anchor'
import type { Point } from './outline'
import type { Drawn } from './plan'

/**
 * The lie of the land under a town: heights at the crossings of a square grid, and between them the two triangles of each
 * of its squares. Everything that has to do with the ground asks this one surface: what is drawn of it, what lies on it
 * and stands on it, where a pointer meets it, and whether a hill is before the sun.
 *
 * Heights are told from that of the model's own origin, which so stays at 0.
 */
export interface ReliefFile {
  /** Metres from one crossing to the next, and metres in one step of the heights. */
  cell: number
  unit: number
  /** Stretches of crossings from west to east: the first one's place in the grid, its height, and each next one's from the one before. */
  rows: number[][]
}

type Vec = readonly [number, number, number]
/** A corner of a face: x, height, z. */
export type Corner = [number, number, number]

/** The shortest and longest side a square of the grid may have, and the most crossings there may be. */
const CELLS = [5, 500] as const
const MOST = 1_000_000
/** How many squares of the grid, each way, are looked at together. */
const BLOCK = 8

export class Relief {
  readonly cell: number
  /** How many crossings there are each way, those nobody measured with their nearest neighbour's height. */
  readonly wide: number
  readonly deep: number
  readonly heights: Float32Array
  /** Where the heights are known: what is not is not drawn. */
  readonly known: Uint8Array
  readonly low: number
  readonly high: number
  /** From the plan to the grid: turned, and moved. */
  private readonly to: readonly [ax: number, az: number, a: number, bx: number, bz: number, b: number]
  private readonly lay: (x: number, z: number) => Point
  private readonly from: Point

  constructor(file: ReliefFile, town: { origin: [number, number]; north?: number }, anchor?: Anchor) {
    const { cell, unit, rows } = file
    if (!(cell >= CELLS[0] && cell <= CELLS[1]) || !(unit > 0) || !Array.isArray(rows) || !rows.length) throw new Error('"relief" lacks "cell", "unit" or "rows"')
    rows.forEach((row, n) => {
      if (!Array.isArray(row) || row.length < 3 || !row.every(Number.isFinite) || !Number.isInteger(row[0]) || !Number.isInteger(row[1])) throw new Error(`relief.rows[${n}]: expected a place in the grid and heights`)
    })
    // Not by spreading: there may be more rows than a call takes arguments.
    const over = (of: (row: number[]) => number, pick: (a: number, b: number) => number) => rows.map(of).reduce((a, b) => pick(a, b))
    const [i0, i1] = [over((r) => r[0], Math.min), over((r) => r[0] + r.length - 3, Math.max)]
    const [k0, k1] = [over((r) => r[1], Math.min), over((r) => r[1], Math.max)]
    this.cell = cell
    this.wide = i1 - i0 + 1
    this.deep = k1 - k0 + 1
    if (this.wide < 2 || this.deep < 2 || this.wide * this.deep > MOST) throw new Error(`"relief" is a grid of ${this.wide} by ${this.deep}`)
    this.heights = new Float32Array(this.wide * this.deep)
    this.known = new Uint8Array(this.wide * this.deep)
    for (const [i, k, first, ...steps] of rows) {
      let h = first
      let at = (k - k0) * this.wide + i - i0
      this.heights[at] = h * unit
      this.known[at] = 1
      for (const step of steps) {
        this.heights[++at] = (h += step) * unit
        this.known[at] = 1
      }
    }
    this.spread()
    const lay = planOf(town, anchor)
    this.from = [i0 * cell, k0 * cell]
    this.lay = lay
    const [ox, oz] = lay(0, 0)
    const [cos, sin] = [lay(1, 0)[0] - ox, oz - lay(1, 0)[1]]
    this.to = [cos / cell, -sin / cell, (oz * sin - ox * cos) / cell - i0, sin / cell, cos / cell, -(ox * sin + oz * cos) / cell - k0]
    const level = this.at(0, 0)
    let [low, high] = [Infinity, -Infinity]
    for (let n = 0; n < this.heights.length; n++) {
      const h = (this.heights[n] -= level)
      if (h < low) low = h
      if (h > high) high = h
    }
    this.low = low
    this.high = high
  }

  /** Gives every crossing nobody measured the height of the nearest that has one, step by step outwards. */
  private spread() {
    const { wide, deep, heights } = this
    const seen = Uint8Array.from(this.known)
    let edge = [...seen.keys()].filter((n) => seen[n])
    while (edge.length) {
      const next: number[] = []
      for (const n of edge) {
        const [i, k] = [n % wide, Math.floor(n / wide)]
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (i + di < 0 || i + di >= wide || k + dk < 0 || k + dk >= deep) continue
          const m = n + di + dk * wide
          if (seen[m]) continue
          seen[m] = 1
          heights[m] = heights[n]
          next.push(m)
        }
      }
      edge = next
    }
  }

  /** Where a crossing of the grid lies on the plan. */
  crossing = (i: number, k: number): Point => this.lay(this.from[0] + i * this.cell, this.from[1] + k * this.cell)
  /** Whether a square of the grid is known at all its corners. */
  whole(i: number, k: number) {
    const n = k * this.wide + i
    return i >= 0 && k >= 0 && i < this.wide - 1 && k < this.deep - 1 && !!(this.known[n] & this.known[n + 1] & this.known[n + this.wide] & this.known[n + this.wide + 1])
  }
  /** Whether the ground there is known, not only taken to go on. */
  has = (x: number, z: number) => this.whole(Math.floor(this.a(x, z)), Math.floor(this.b(x, z)))
  private a = (x: number, z: number) => this.to[0] * x + this.to[1] * z + this.to[2]
  private b = (x: number, z: number) => this.to[3] * x + this.to[4] * z + this.to[5]

  /** How high the ground is there; past the edge of what is known, as high as at its edge. */
  at = (x: number, z: number): number => this.on(this.a(x, z), this.b(x, z))
  private on(a: number, b: number) {
    const { wide, deep, heights } = this
    a = Math.max(0, Math.min(wide - 1, a))
    b = Math.max(0, Math.min(deep - 1, b))
    const [i, k] = [Math.min(wide - 2, Math.floor(a)), Math.min(deep - 2, Math.floor(b))]
    const [u, v, n] = [a - i, b - k, k * wide + i]
    const [h00, h10, h01, h11] = [heights[n], heights[n + 1], heights[n + wide], heights[n + wide + 1]]
    return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01)
  }

  /** The way up from the ground at a crossing, on the plan. */
  private up(i: number, k: number): Corner {
    const { wide, deep, heights, cell, to } = this
    const h = (p: number, q: number) => heights[Math.max(0, Math.min(deep - 1, q)) * wide + Math.max(0, Math.min(wide - 1, p))]
    const [da, db] = [(h(i + 1, k) - h(i - 1, k)) / (2 * cell), (h(i, k + 1) - h(i, k - 1)) / (2 * cell)]
    const n: Corner = [-(da * to[0] + db * to[3]) * cell, 1, -(da * to[1] + db * to[4]) * cell]
    const long = Math.hypot(...n)
    return [n[0] / long, n[1] / long, n[2] / long]
  }
  private ups: Float32Array | null = null
  /** The way up from the ground turning evenly from crossing to crossing, so that the land looks round and what lies on it as it does. */
  normal(x: number, z: number): Corner {
    const { wide, deep } = this
    if (!this.ups) {
      this.ups = new Float32Array(wide * deep * 3)
      for (let k = 0; k < deep; k++) for (let i = 0; i < wide; i++) this.ups.set(this.up(i, k), (k * wide + i) * 3)
    }
    const { ups } = this
    const a = Math.max(0, Math.min(wide - 1, this.a(x, z)))
    const b = Math.max(0, Math.min(deep - 1, this.b(x, z)))
    const [i, k] = [Math.min(wide - 2, Math.floor(a)), Math.min(deep - 2, Math.floor(b))]
    const [u, v, n] = [a - i, b - k, (k * wide + i) * 3]
    // What each corner of the triangle has of it; asked for every corner of a town's streets.
    const [m, o] = [n + (u >= v ? 3 : wide * 3), n + wide * 3 + 3]
    const [r, s] = [Math.max(u, v), Math.min(u, v)]
    const mixed = (c: number) => ups[n + c] * (1 - r) + ups[m + c] * (r - s) + ups[o + c] * s
    const [x1, y1, z1] = [mixed(0), mixed(1), mixed(2)]
    const long = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1) || 1
    return [x1 / long, y1 / long, z1 / long]
  }

  /**
   * Goes along a line over the plan from edge to edge of the triangles under it, and says how far along each is; between
   * two of them the ground is straight. Ends where `each` says true, at `to`, or where the grid does.
   */
  private along([ox, , oz]: Vec, [dx, , dz]: Vec, from: number, to: number, each: (t: number, ground: number) => boolean) {
    const [a0, b0] = [this.a(ox, oz), this.b(ox, oz)]
    const [da, db] = [this.to[0] * dx + this.to[1] * dz, this.to[3] * dx + this.to[4] * dz]
    // The stretch of it that is over the grid.
    for (const [o, d, end] of [[a0, da, this.wide - 1], [b0, db, this.deep - 1]]) {
      if (Math.abs(d) < 1e-12) {
        if (o < 0 || o > end) return
        continue
      }
      from = Math.max(from, Math.min(-o / d, (end - o) / d))
      to = Math.min(to, Math.max(-o / d, (end - o) / d))
    }
    if (!(from < to)) return
    const lines = [[a0, da], [b0, db], [a0 - b0, da - db]].map(([o, d]) => {
      if (Math.abs(d) < 1e-12) return { next: Infinity, step: Infinity }
      const at = o + d * from
      const first = d > 0 ? Math.floor(at + 1e-9) + 1 : Math.ceil(at - 1e-9) - 1
      return { next: (first - o) / d, step: Math.abs(1 / d) }
    })
    if (each(from, this.on(a0 + da * from, b0 + db * from))) return
    for (;;) {
      const t = Math.min(to, lines[0].next, lines[1].next, lines[2].next)
      if (each(t, this.on(a0 + da * t, b0 + db * t)) || t >= to) return
      for (const line of lines) while (line.next <= t + 1e-12) line.next += line.step
    }
  }

  /** How far along a line it first meets the ground, in its own lengths; null where it does not. Past the edge the lowest ground goes on. */
  cast(from: Vec, way: Vec, reach = Infinity): number | null {
    const [oy, dy] = [from[1], way[1]]
    if (Math.hypot(way[0], way[2]) < 1e-9) {
      const t = dy < 0 ? (this.at(from[0], from[2]) - oy) / dy : Infinity
      return Number.isFinite(t) && t <= reach ? Math.max(0, t) : null
    }
    // Over the highest hill there is nothing to meet.
    const start = dy < 0 && oy > this.high ? (this.high - oy) / dy : 0
    const end = Math.min(reach, dy > 0 ? (this.high - oy) / dy : dy < 0 ? (this.low - oy) / dy : Infinity)
    let met: number | null = null
    let [before, over] = [start, Infinity]
    this.along(from, way, start, end + 1e-9, (t, ground) => {
      const now = oy + dy * t - ground
      if (now < 0) met = over === Infinity ? t : before + ((t - before) * over) / (over - now)
      ;[before, over] = [t, now]
      return met !== null
    })
    if (met !== null) return met
    return dy < 0 && end < reach ? Math.max(0, end) : null
  }

  /**
   * How many metres further down a point lands that goes `sx` and `sz` along for each of them, where that is near by and
   * the ground there falls less than the way does: found by asking a few times how high it is. null where a line has to be drawn.
   */
  drop(x: number, y: number, z: number, sx: number, sz: number): number | null {
    let t = y - this.at(x, z)
    if (t <= 0) return 0
    const along = Math.hypot(sx, sz)
    for (let n = 0; n < 8; n++) {
      if (t * along > this.cell || t < 0) return null
      const next = y - this.at(x + sx * t, z + sz * t)
      const step = Math.abs(next - t)
      t = next
      // Less than a hand's breadth of shadow.
      if (step * along < 0.1) return t
    }
    return null
  }

  /** Whether the ground is in the way of a line that goes up from a point. */
  hides = (from: Vec, way: Vec) => this.cast(from, way) !== null

  private tops: Float32Array | null = null
  /** The highest ground of each block of the grid. */
  private topsOf() {
    const { wide, deep, heights } = this
    const [columns, rows] = [Math.ceil((wide - 1) / BLOCK), Math.ceil((deep - 1) / BLOCK)]
    const tops = new Float32Array(columns * rows).fill(-Infinity)
    for (let k = 0; k < rows; k++)
      for (let i = 0; i < columns; i++)
        for (let q = k * BLOCK; q <= Math.min(deep - 1, (k + 1) * BLOCK); q++)
          for (let p = i * BLOCK; p <= Math.min(wide - 1, (i + 1) * BLOCK); p++) tops[k * columns + i] = Math.max(tops[k * columns + i], heights[q * wide + p])
    return tops
  }

  /** How steeply one has to look up from a point to look over all the ground that way: metres up for each along, `least` at the least. */
  rise([x, y, z]: Vec, dx: number, dz: number, least: number): number {
    const long = Math.hypot(dx, dz) || 1
    const [ux, uz] = [dx / long, dz / long]
    const [a, b] = [this.a(x, z), this.b(x, z)]
    const [da, db] = [this.to[0] * ux + this.to[1] * uz, this.to[3] * ux + this.to[4] * uz]
    // A point off the grid may still look over it.
    if (a < 0 || b < 0 || a > this.wide - 1 || b > this.deep - 1) {
      let over = least
      this.along([x, y, z], [ux, 0, uz], 0, Infinity, (t, ground) => {
        if (t > 1e-6) over = Math.max(over, (ground - y) / t)
        return false
      })
      return over
    }
    const tops = (this.tops ??= this.topsOf())
    const [columns, rows] = [Math.ceil((this.wide - 1) / BLOCK), Math.ceil((this.deep - 1) / BLOCK)]
    let most = least
    const look = (t: number, ground: number) => {
      if (t > 1e-6) most = Math.max(most, (ground - y) / t)
      return false
    }
    // From block to block of the grid: one whose highest ground would not be steeper is passed over whole.
    let [i, k, t] = [Math.floor(a / BLOCK), Math.floor(b / BLOCK), 0]
    while (i >= 0 && k >= 0 && i < columns && k < rows) {
      const ta = da ? ((i + (da > 0 ? 1 : 0)) * BLOCK - a) / da : Infinity
      const tb = db ? ((k + (db > 0 ? 1 : 0)) * BLOCK - b) / db : Infinity
      const end = Math.min(ta, tb)
      if (t < 1e-6 || (tops[k * columns + i] - y) / t > most) this.along([x, y, z], [ux, 0, uz], t, end, look)
      // From here on not even the highest hill would be steeper.
      if ((this.high - y) / end <= most) break
      t = end
      if (ta <= tb) i += Math.sign(da)
      else k += Math.sign(db)
    }
    return most
  }

  /** The three ways the edges of its triangles run: each is where one of these is a whole number. */
  private readonly edges = [(p: Corner) => this.a(p[0], p[2]), (p: Corner) => this.b(p[0], p[2]), (p: Corner) => this.a(p[0], p[2]) - this.b(p[0], p[2])]
  /**
   * Cuts a face along the edges of the triangles it lies over, so that each piece can lie on one of them. What its corners
   * have for a height goes along; upright faces are cut as well as level ones.
   */
  cut(face: readonly Corner[]): Corner[][] {
    let pieces: Corner[][] = [face as Corner[]]
    for (const of of this.edges) {
      const next: Corner[][] = []
      for (const piece of pieces) {
        let rest = piece
        let [least, most] = [Infinity, -Infinity]
        for (const p of piece) {
          const n = of(p)
          if (n < least) least = n
          if (n > most) most = n
        }
        // Most of a town's faces are smaller than a square of the grid.
        if (Math.floor(least + 1e-6) + 1 >= most - 1e-6) {
          next.push(piece)
          continue
        }
        for (let line = Math.floor(least + 1e-6) + 1; line < most - 1e-6; line++) {
          const [under, over]: Corner[][] = [[], []]
          rest.forEach((p, i) => {
            const q = rest[(i + 1) % rest.length]
            const [dp, dq] = [of(p) - line, of(q) - line]
            if (dp <= 0) under.push(p)
            if (dp >= 0) over.push(p)
            if (dp * dq >= 0) return
            const t = dp / (dp - dq)
            const met: Corner = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]
            under.push(met)
            over.push(met)
          })
          if (under.length > 2) next.push(under)
          rest = over
        }
        if (rest.length > 2) next.push(rest)
      }
      pieces = next
    }
    return pieces
  }
}

/* ---------------------------------------------------------------- */
/*  Making one                                                        */
/* ---------------------------------------------------------------- */
/** Metres between two points a line of one height is taken as. */
const ALONG = 15
/** How many of the nearest heights are asked for on each side of a crossing, of eight sides; and how far off, in squares of the grid. */
const EACH = 3
const FURTHEST = 14

/** What a map calls the height of a point or a contour. */
const ELEVATION = ['ele', 'elevation', 'elev', 'quota', 'contour', 'height', 'z']

/**
 * The heights at the crossings of a grid, from points and lines whose height is known: at each crossing a plane is laid
 * through the nearest of them all round it, those nearest counting most. `wanted`: whether a point of the plan needs ground.
 */
export function makeRelief(drawn: readonly Drawn[], wanted: (at: Point) => boolean, { cell = 50, unit = 0.1, key }: { cell?: number; unit?: number; key?: string } = {}): ReliefFile {
  if (!(cell >= CELLS[0] && cell <= CELLS[1])) throw new Error(`the squares of the relief are ${CELLS[0]} to ${CELLS[1]} metres, not ${cell}`)
  const bins = new Map<string, [number, number, number][]>()
  const put = (x: number, z: number, h: number) => {
    const at = `${Math.floor(x / cell)},${Math.floor(z / cell)}`
    const bin = bins.get(at)
    if (bin) bin.push([x, z, h])
    else bins.set(at, [[x, z, h]])
  }
  for (const { points, properties } of drawn) {
    const said = (key ? [key] : ELEVATION).map((name) => properties[name]).find((v) => v !== undefined && v !== null && v !== '')
    const h = Number(said)
    if (said === undefined || !Number.isFinite(h)) continue
    points.forEach(([x, z], i) => {
      put(x, z, h)
      const next = points[i + 1]
      if (!next) return
      const steps = Math.ceil(Math.hypot(next[0] - x, next[1] - z) / ALONG)
      for (let s = 1; s < steps; s++) put(x + ((next[0] - x) * s) / steps, z + ((next[1] - z) * s) / steps, h)
    })
  }
  if (!bins.size) throw new Error('no point or line of the relief says how high it is')
  const heightAt = (x: number, z: number): number | null => {
    const [ci, ck] = [Math.floor(x / cell), Math.floor(z / cell)]
    const sides: [number, number, number, number][][] = Array.from({ length: 8 }, () => [])
    for (let ring = 0; ring <= FURTHEST; ring++) {
      for (let i = -ring; i <= ring; i++)
        for (let k = -ring; k <= ring; k += Math.abs(i) === ring || ring === 0 ? 1 : 2 * ring)
          for (const [px, pz, h] of bins.get(`${ci + i},${ck + k}`) ?? []) {
            const [dx, dz] = [px - x, pz - z]
            sides[Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 8) % 8].push([dx, dz, h, dx * dx + dz * dz])
          }
      // One more ring than is needed: what is in the corner of one is further than what is beside it.
      if (ring > 0 && sides.filter((s) => s.length).length >= (ring < 4 ? 7 : ring < 8 ? 5 : 3)) break
    }
    const near = sides.flatMap((s) => s.sort((a, b) => a[3] - b[3]).slice(0, EACH))
    if (!near.length) return null
    // A plane by least squares about the crossing: h = p + q·dx + r·dz.
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    let [least, most] = [Infinity, -Infinity]
    for (const [dx, dz, h, d] of near) {
      const w = 1 / (d + 4) ** 1.5
      const [wx, wz] = [w * dx, w * dz]
      ;[w, wx, wz, wx * dx, wx * dz, wz * dz, w * h, wx * h, wz * h].forEach((v, n) => (m[n] += v))
      least = Math.min(least, h)
      most = Math.max(most, h)
    }
    // A little stiff, so that heights all on one line do not tip it over.
    const stiff = m[0] * (cell / 25) ** 2
    const [s, sx, sz, xx, xz, zz, h, xh, zh] = m
    const [A, B, C] = [xx + stiff, xz, zz + stiff]
    const [a, b, c] = [A - (sx * sx) / s, B - (sx * sz) / s, C - (sz * sz) / s]
    const [e, f] = [xh - (sx * h) / s, zh - (sz * h) / s]
    const det = a * c - b * b
    const [q, r] = det > 0 ? [(e * c - f * b) / det, (f * a - e * b) / det] : [0, 0]
    const spare = (most - least) * 0.15
    return Math.max(least - spare, Math.min(most + spare, (h - q * sx - r * sz) / s))
  }
  // The squares that have something of what is wanted, and the crossings at their corners.
  let [i0, i1, k0, k1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const key of bins.keys()) {
    const [i, k] = key.split(',').map(Number)
    ;[i0, i1, k0, k1] = [Math.min(i0, i), Math.max(i1, i), Math.min(k0, k), Math.max(k1, k)]
  }
  if ((i1 - i0 + 4) * (k1 - k0 + 4) > MOST) throw new Error(`the heights reach over ${Math.round(((i1 - i0) * cell) / 1000)} by ${Math.round(((k1 - k0) * cell) / 1000)} km, too far for squares of ${cell} m: give fewer of them, or larger squares`)
  const needed = new Set<string>()
  for (let k = k0 - 1; k <= k1 + 1; k++)
    for (let i = i0 - 1; i <= i1 + 1; i++) {
      const spots = [0.02, 0.35, 0.65, 0.98]
      if (!spots.some((u) => spots.some((v) => wanted([(i + u) * cell, (k + v) * cell])))) continue
      for (const [di, dk] of [[0, 0], [1, 0], [0, 1], [1, 1]]) needed.add(`${i + di},${k + dk}`)
    }
  const rows: number[][] = []
  for (let k = k0 - 1; k <= k1 + 2; k++) {
    let row: number[] | null = null
    let before = 0
    for (let i = i0 - 1; i <= i1 + 2; i++) {
      const h = needed.has(`${i},${k}`) ? heightAt(i * cell, k * cell) : null
      if (h === null) {
        row = null
        continue
      }
      const steps = Math.round(h / unit)
      if (row) row.push(steps - before)
      else rows.push((row = [i, k, steps]))
      before = steps
    }
  }
  if (!rows.length) throw new Error('none of the heights of the relief lie where the town does')
  return { cell, unit, rows }
}
