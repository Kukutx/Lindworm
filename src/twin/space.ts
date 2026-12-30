import type { EntityModel } from './model'

/**
 * What stands near what, and what stands in what: the ground each thing takes up, and a way to find those about a spot
 * without looking at all of them. It knows nothing of twins; `state.ts` asks it for formulas.
 */

/** The ground a thing takes up, where it stands. */
export interface Footprint {
  id: string
  /** Its middle. */
  x: number
  z: number
  /** How far its farthest corner is from there. */
  reach: number
  /** Its outline, and the holes in it: x and z of each corner, one after the other. */
  rings: readonly Float64Array[]
}

const RAD = Math.PI / 180

/** Corners turned and put where the thing stands. */
function placed(ring: readonly (readonly [number, number])[], x: number, z: number, sin: number, cos: number) {
  const out = new Float64Array(ring.length * 2)
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i]
    out[2 * i] = x + a * cos + b * sin
    out[2 * i + 1] = z - a * sin + b * cos
  }
  return out
}

export function footprintOf(id: string, { x, z, heading }: { x: number; z: number; heading: number }, size: readonly [number, number, number], own?: Pick<EntityModel, 'outline' | 'holes'>): Footprint {
  const [sin, cos] = [Math.sin(heading * RAD), Math.cos(heading * RAD)]
  if (own?.outline) {
    const rings = [own.outline, ...(own.holes ?? [])].map((ring) => placed(ring, x, z, sin, cos))
    let far = 0
    for (const [a, b] of own.outline) far = Math.max(far, a * a + b * b)
    return { id, x, z, reach: Math.sqrt(far), rings }
  }
  // The box, written out: there are thousands of them, and each is worked out again whenever anything moves.
  const [w, d] = [size[0] / 2, size[2] / 2]
  const [ax, az, bx, bz] = [w * cos, -w * sin, d * sin, d * cos]
  const box = new Float64Array(8)
  box[0] = x - ax - bx
  box[1] = z - az - bz
  box[2] = x + ax - bx
  box[3] = z + az - bz
  box[4] = x + ax + bx
  box[5] = z + az + bz
  box[6] = x - ax + bx
  box[7] = z - az + bz
  return { id, x, z, reach: Math.sqrt(w * w + d * d), rings: [box] }
}

function within(ring: Float64Array, x: number, z: number) {
  let yes = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[j], ring[j + 1]]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) yes = !yes
  }
  return yes
}

/** Whether a spot lies on the ground a thing takes up. */
export function holds({ rings }: Footprint, x: number, z: number) {
  if (!within(rings[0], x, z)) return false
  for (let i = 1; i < rings.length; i++) if (within(rings[i], x, z)) return false
  return true
}

/** How much ground it is, in square metres. */
function extent({ rings }: Footprint) {
  const one = (ring: Float64Array) => {
    let twice = 0
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) twice += ring[j] * ring[i + 1] - ring[i] * ring[j + 1]
    return Math.abs(twice) / 2
  }
  return rings.reduce((sum, ring, i) => (i ? sum - one(ring) : one(ring)), 0)
}

/** From a spot to a stretch, squared. */
function toStretch(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const square = dx * dx + dz * dz
  const t = square === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square))
  const ox = x - ax - t * dx
  const oz = z - az - t * dz
  return ox * ox + oz * oz
}
/** Which side of a line a spot is on, by its sign. */
const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax)

/** Metres between the ground of two things, edge to edge; 0 where they touch or one stands on the other. */
export function gapBetween(a: Footprint, b: Footprint): number {
  if (holds(a, b.rings[0][0], b.rings[0][1]) || holds(b, a.rings[0][0], a.rings[0][1])) return 0
  let least = Infinity
  for (const p of a.rings) {
    for (const q of b.rings) {
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const ax = p[j]
        const az = p[j + 1]
        const bx = p[i]
        const bz = p[i + 1]
        for (let k = 0, l = q.length - 2; k < q.length; l = k, k += 2) {
          const cx = q[l]
          const cz = q[l + 1]
          const dx = q[k]
          const dz = q[k + 1]
          if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return 0
          least = Math.min(least, toStretch(bx, bz, cx, cz, dx, dz), toStretch(dx, dz, ax, az, bx, bz))
        }
      }
    }
  }
  return Math.sqrt(least)
}

/** So many times wider than most of its kind, and a thing is kept apart: one road would make every search a long one. */
const LARGE = 4

/**
 * Some things by where they stand, in the squares of a grid: whoever looks for those about a spot looks in the squares
 * about it, and no farther than what is left could be near enough, whatever its size.
 */
export class Ground {
  private readonly cell: number
  /** The squares, by row and column from the corner; `first[i]` to `first[i + 1]` are those of square i in `list`. */
  private readonly x0: number = 0
  private readonly z0: number = 0
  private readonly columns: number = 1
  private readonly rows: number = 1
  private readonly first: Int32Array
  private readonly list: Footprint[] = []
  /** The farthest any in the grid reaches from its middle, and those that reach much farther. */
  private readonly widest: number = 0
  private readonly large: Footprint[] = []
  constructor(all: readonly Footprint[]) {
    const typical = [...all].sort((a, b) => a.reach - b.reach)[all.length >> 1]?.reach ?? 0
    const small: Footprint[] = []
    let [x1, z1] = [-Infinity, -Infinity]
    let [x0, z0] = [Infinity, Infinity]
    for (const f of all) {
      if (f.reach > LARGE * typical) {
        this.large.push(f)
        continue
      }
      small.push(f)
      this.widest = Math.max(this.widest, f.reach)
      x0 = Math.min(x0, f.x)
      z0 = Math.min(z0, f.z)
      x1 = Math.max(x1, f.x)
      z1 = Math.max(z1, f.z)
    }
    // About two to a square, were they spread evenly; and never so small that a square is empty ground within one of them.
    this.cell = Math.max(typical, Math.sqrt((2 * (x1 - x0) * (z1 - z0)) / small.length) || 0, Math.max(x1 - x0, z1 - z0) / 256 || 0, 0.1)
    if (small.length) {
      this.x0 = x0
      this.z0 = z0
      this.columns = Math.floor((x1 - x0) / this.cell) + 1
      this.rows = Math.floor((z1 - z0) / this.cell) + 1
    }
    this.first = new Int32Array(this.columns * this.rows + 1)
    const squares = small.map((f) => this.row(f.z) * this.columns + this.column(f.x))
    for (const s of squares) this.first[s + 1]++
    for (let i = 1; i < this.first.length; i++) this.first[i] += this.first[i - 1]
    const next = this.first.slice()
    small.forEach((f, i) => (this.list[next[squares[i]]++] = f))
  }
  private column = (x: number) => Math.max(0, Math.min(this.columns - 1, Math.floor((x - this.x0) / this.cell)))
  private row = (z: number) => Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.z0) / this.cell)))

  /** Each whose middle may be within some metres of a spot. */
  private about(x: number, z: number, metres: number, each: (other: Footprint) => void) {
    for (const f of this.large) each(f)
    const [left, right, top, foot] = [this.column(x - metres), this.column(x + metres), this.row(z - metres), this.row(z + metres)]
    for (let r = top; r <= foot; r++) {
      const [from, to] = [this.first[r * this.columns + left], this.first[r * this.columns + right + 1]]
      for (let i = from; i < to; i++) each(this.list[i])
    }
  }

  /** The nearest one that `fits`, and how far off it is. */
  nearest(me: Footprint, fits: (id: string) => boolean): { id: string; gap: number } | null {
    let id = ''
    let least = Infinity
    const look = (other: Footprint) => {
      const [dx, dz] = [other.x - me.x, other.z - me.z]
      // The way between the middles less both reaches is never more than the gap.
      const room = least + other.reach + me.reach
      if (dx * dx + dz * dz > room * room || !fits(other.id)) return
      const gap = gapBetween(me, other)
      if (gap > least || (gap === least && other.id > id)) return
      least = gap
      id = other.id
    }
    for (const f of this.large) look(f)
    // Out from its own square, a ring of them at a time, until the next is too far off.
    const [c, r] = [this.column(me.x), this.row(me.z)]
    // From outside the grid, the first squares are farther off than their number says: that only makes it look on.
    for (let ring = 0; ring < Math.max(this.columns, this.rows); ring++) {
      if ((ring - 1) * this.cell > least + me.reach + this.widest) break
      for (let z = Math.max(0, r - ring); z <= Math.min(this.rows - 1, r + ring); z++) {
        const whole = Math.abs(z - r) === ring
        for (let x = c - ring; x <= c + ring; x += whole || ring === 0 ? 1 : 2 * ring) {
          if (x < 0 || x >= this.columns) continue
          for (let i = this.first[z * this.columns + x]; i < this.first[z * this.columns + x + 1]; i++) look(this.list[i])
        }
      }
    }
    return least === Infinity ? null : { id, gap: least }
  }

  /** How many that `fit` are within some metres of it. */
  within(me: Footprint, metres: number, fits: (id: string) => boolean): number {
    let n = 0
    this.about(me.x, me.z, metres + me.reach + this.widest, (other) => {
      if (Math.hypot(other.x - me.x, other.z - me.z) - other.reach - me.reach <= metres && fits(other.id) && gapBetween(me, other) <= metres) n++
    })
    return n
  }

  /** How many that `fit` have their middle on its ground. */
  on(me: Footprint, fits: (id: string) => boolean): number {
    let n = 0
    this.about(me.x, me.z, me.reach, (other) => {
      if (fits(other.id) && holds(me, other.x, other.z)) n++
    })
    return n
  }

  /** The one whose ground its middle is on: the smallest of them, where one lies in another. */
  under(me: Footprint, fits: (id: string) => boolean): string | null {
    let id: string | null = null
    let least = Infinity
    this.about(me.x, me.z, this.widest, (other) => {
      if (!fits(other.id) || !holds(other, me.x, me.z)) return
      const size = extent(other)
      if (size > least || (size === least && id !== null && other.id > id)) return
      least = size
      id = other.id
    })
    return id
  }
}
