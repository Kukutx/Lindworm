import * as THREE from 'three'
import { reducedMotion } from '../../../app/motion'
import { mats } from '../../../scene/materials'
import { sky } from '../../../scene/sky'
import { useStore } from '../../../store/useStore'
import type { SurroundingsModel } from '../../../twin/model'
import { boxOf, simplified, stripOf, type Point } from '../../../twin/outline'
import type { Corner, Relief } from '../../../twin/relief'
import type { Piece } from '../surroundings'
import type { City } from '../../../twin/cityTiles'
import { areaOf, type Town, type TownBuilding, type TownGround, type TownWay } from '../../../twin/town'

/**
 * A town drawn: its ground, ways, buildings and trees in squares of their own, so that only what is in view is drawn,
 * each square one mesh for what stands and one for what lies flat. The numbers are packed small, and the squares are
 * made one after another from the middle outwards, each rising as it comes, so that the page never waits for them.
 *
 * A town that comes in squares of its own is first drawn as it looks from afar, and each square takes the place of its
 * part of that once it is there and made, and gives it back as it goes.
 */

/** Side of a square, in metres. */
const SQUARE = 420
/** Steps of a square's numbers in a metre: 16 bits then reach half a kilometre either way. */
const STEPS = 60
type Rgb = [number, number, number]
/** A bay of a front and a storey, in metres, and how many of each the picture of a front shows. */
const BAY = 3.2
const SHOWN = 8
/** Milliseconds of a frame that may go into making squares. */
const BUDGET = 6
/** Seconds a square takes to rise. */
const RISE = 0.9
/** How many squares of the land's grid are one mesh, each way, and how far its cut edge goes down past the lowest of it, in metres. */
const LAND = 20
const UNDER = 4
/** How much further apart what lies on land that is not level lies than on a level: neither is told from the other at a slant otherwise. */
const APART = 2.5
/** How much steeper the land is lit than it is, as maps shade theirs: hills of a few degrees are seen by their light. Heights are drawn as they are, and while the sun is looked at so is the light. */
const STEEPER = 2.2
/** Metres a wall may be longer at its foot than its windows are told from, before it stands on a base of its own. */
const BASE = 0.6

const WALLS = ['#f3f5fc', '#e8ecf8', '#eef0f7', '#e2e8f8', '#f6f5f3']
const ROOFS = ['#d5dcf1', '#c9d2ec', '#dde2f2']
/** What a town of brick keeps for its towers and churches, whatever its houses are painted. */
const STONE = '#d9b7a1'
/** And the covering of what is no house: sheds, stations, halls. */
const HALL: Rgb = [0.72, 0.73, 0.76]
const FLAT: Record<TownGround['kind'] | TownWay['kind'], [color: string, y: number]> = {
  green: ['#cfe8d2', 0.01],
  sport: ['#bfe0d0', 0.022],
  square: ['#f4f1ec', 0.034],
  water: ['#a9c8f5', 0.046],
  walk: ['#f6f4f0', 0.058],
  street: ['#fbfbfe', 0.07],
  main: ['#d3dbf3', 0.082],
  rail: ['#c4c9da', 0.094],
}
const CROWNS = ['#6fbf8b', '#5fb481', '#80c78f', '#8fcc8d', '#58a97b']

/* ---------------------------------------------------------------- */
/*  Fronts                                                            */
/* ---------------------------------------------------------------- */
/** The same dice for the same thing each time. */
export const chance = (seed: number) => {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return n - Math.floor(n)
}

/** Windows by day, or what is lit of them by night: eight bays of eight storeys, the lowest an arcade of shops and doors. */
function fronts(night: boolean) {
  const cell = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = cell * SHOWN
  const g = canvas.getContext('2d')!
  g.fillStyle = night ? '#000000' : '#ffffff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  for (let row = 0; row < SHOWN; row++) {
    for (let bay = 0; bay < SHOWN; bay++) {
      const [x, y] = [bay * cell, (SHOWN - 1 - row) * cell]
      const dice = chance(row * 31 + bay * 7 + 3)
      if (row === 0) {
        if (night && dice > 0.62) continue
        g.fillStyle = night ? `rgb(255 ${190 + dice * 40} ${110 + dice * 60} / ${0.5 + dice * 0.5})` : '#b9ada9'
        g.beginPath()
        g.moveTo(x + 11, y + cell)
        g.lineTo(x + 11, y + 26)
        g.arc(x + 32, y + 26, 21, Math.PI, 0)
        g.lineTo(x + 53, y + cell)
        g.fill()
        continue
      }
      if (night) {
        if (dice > 0.4) continue
        g.fillStyle = `rgb(255 ${196 + dice * 100} ${120 + dice * 180} / ${0.55 + dice})`
        g.fillRect(x + 22, y + 14, 20, 32)
        continue
      }
      g.fillStyle = '#ffffff'
      g.fillRect(x + 18, y + 10, 28, 40)
      g.fillStyle = dice > 0.5 ? '#93a0bd' : '#8290ae'
      g.fillRect(x + 22, y + 14, 20, 32)
      // Shutters, open at some.
      if (dice < 0.6) {
        g.fillStyle = '#c3c8b8'
        g.fillRect(x + 11, y + 13, 9, 34)
        g.fillRect(x + 44, y + 13, 9, 34)
      }
      g.fillStyle = '#d9d8d8'
      g.fillRect(x + 16, y + 49, 32, 3)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1 / SHOWN, 1 / SHOWN)
  texture.anisotropy = 8
  return texture
}

const made = () => ({
  solid: new THREE.MeshLambertMaterial({ vertexColors: true, map: fronts(false), emissive: '#ffffff', emissiveMap: fronts(true), emissiveIntensity: 0 }),
  flat: steeper(new THREE.MeshLambertMaterial({ vertexColors: true })),
  tree: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
})
let materials: ReturnType<typeof made> | null = null
const steep = { value: STEEPER }
const lit = new WeakSet<THREE.Material>()
/** Lights what a material covers as if it were steeper; what is level or upright stays as it is. */
function steeper<M extends THREE.Material>(material: M): M {
  if (lit.has(material)) return material
  lit.add(material)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.steep = steep
    shader.vertexShader = `uniform float steep;\n${shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(vec3(objectNormal.x * steep, objectNormal.y, objectNormal.z * steep));')}`
  }
  material.needsUpdate = true
  return material
}
let chosenMat: THREE.MeshBasicMaterial | null = null

/* ---------------------------------------------------------------- */
/*  Shapes                                                            */
/* ---------------------------------------------------------------- */
type Vec = [x: number, y: number, z: number]
const rgbOf = (color: string): Rgb => new THREE.Color(color).toArray() as Rgb
const tinted = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k]

/** Collects faces, and packs them. */
export class Faces {
  private position: number[] = []
  private normal: number[] = []
  private color: number[] = []
  private uv: number[] = []
  private index: number[] = []
  private readonly middle: Point
  /** How high its own zero lies, and that of what is being added. */
  private readonly zero: number
  base = 0
  /** Kept to the last digit: what lies on a slope lies less than a step of the packed numbers over it. */
  private readonly exact: boolean
  constructor(middle: Point, zero = 0, exact = false) {
    this.middle = middle
    this.zero = zero
    this.exact = exact
  }

  corner([x, y, z]: Vec, [nx, ny, nz]: Vec, [r, g, b]: Rgb, u = 0, v = 0) {
    const at = [(x - this.middle[0]) * STEPS, (y + this.base - this.zero) * STEPS, (z - this.middle[1]) * STEPS]
    if (this.exact) this.position.push(at[0], at[1], at[2], 0)
    else this.position.push(Math.round(at[0]), Math.round(at[1]), Math.round(at[2]), 0)
    this.normal.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0)
    this.color.push(Math.min(255, Math.round(r * 255)), Math.min(255, Math.round(g * 255)), Math.min(255, Math.round(b * 255)), 255)
    this.uv.push(u, v)
    return this.position.length / 4 - 1
  }

  /** A wall from a to b, seen from the side its outline has on its right, its windows a whole number of bays wide. */
  wall(a: Point, b: Point, foot: number, top: number, color: Rgb, windows: { from: number; shift: number } | null) {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]]
    const long = Math.hypot(dx, dz)
    if (long < 0.05 || top <= foot) return
    const n: Vec = [dz / long, 0, -dx / long]
    const bays = windows && long > 2.2 ? Math.max(1, Math.round(long / BAY)) : 0
    const [u0, v0] = [windows?.shift ?? 0, windows?.from ?? 0]
    const storeys = bays ? Math.max(1, Math.round((top - foot) / BAY)) : 0
    // Darker at its foot, where the street takes the light.
    const low = foot > 1 ? color : tinted(color, 0.8)
    const i = this.corner([a[0], foot, a[1]], n, low, u0, v0)
    this.corner([b[0], foot, b[1]], n, low, u0 + bays, v0)
    this.corner([a[0], top, a[1]], n, color, u0, v0 + storeys)
    this.corner([b[0], top, b[1]], n, color, u0 + bays, v0 + storeys)
    this.index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }

  /** A flat face through three corners or more, facing upwards. */
  slope(points: readonly Vec[], color: Rgb) {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = points
    let n: Vec = [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)]
    const long = Math.hypot(...n) || 1
    const over = n[1] < 0
    n = n.map((c) => (over ? -c : c) / long) as Vec
    const from = this.position.length / 4
    for (const p of points) this.corner(p, n, color)
    for (let i = 2; i < points.length; i++) this.index.push(from, from + (over ? i : i - 1), from + (over ? i - 1 : i))
  }

  /** The end of a wall under a roof's ridge. */
  gable(a: Vec, b: Vec, top: Vec, n: Vec, color: Rgb) {
    const i = this.corner(a, n, color)
    this.corner(top, n, color)
    this.corner(b, n, color)
    this.index.push(i, i + 1, i + 2)
  }

  /** An outline with its holes, level, facing upwards. */
  level(outline: readonly Point[], holes: readonly (readonly Point[])[], y: number, color: Rgb) {
    const vectors = [outline, ...holes].map((ring) => ring.map(([x, z]) => new THREE.Vector2(x, z)))
    const all = vectors.flat()
    const from = this.position.length / 4
    for (const { x, y: z } of all) this.corner([x, y, z], [0, 1, 0], color)
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1))) {
      const [p, q, r] = [all[a], all[b], all[c]]
      const up = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0
      this.index.push(from + a, from + (up ? b : c), from + (up ? c : b))
    }
  }

  /** The same laid on the land, `y` over it: cut where that bends. */
  lay(outline: readonly Point[], holes: readonly (readonly Point[])[], y: number, color: Rgb, land: Relief) {
    const vectors = [outline, ...holes].map((ring) => ring.map(([x, z]) => new THREE.Vector2(x, z)))
    const all = vectors.flat()
    for (const face of THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1))) {
      const [p, q, r] = face.map((n): Corner => [all[n].x, 0, all[n].y])
      const up = (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]) < 0
      for (const piece of land.cut(up ? [p, q, r] : [p, r, q])) {
        // A river that is the bounds of a town goes on past them, where there is no ground for it.
        const n = piece.length
        if (!land.has(piece.reduce((sum, [x]) => sum + x, 0) / n, piece.reduce((sum, [, , z]) => sum + z, 0) / n)) continue
        const from = this.position.length / 4
        for (const [x, , z] of piece) this.corner([x, land.at(x, z) + y, z], land.normal(x, z), color)
        for (let i = 2; i < piece.length; i++) this.index.push(from, from + i - 1, from + i)
      }
    }
  }

  made(): THREE.BufferGeometry | null {
    if (!this.index.length) return null
    const g = new THREE.BufferGeometry()
    // A road or a park may reach further than the packed numbers do.
    const far = this.exact || this.position.some((n) => Math.abs(n) > 32767)
    g.setAttribute('position', new THREE.BufferAttribute(far ? new Float32Array(this.position) : new Int16Array(this.position), 4))
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.normal), 4, true))
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.color), 4, true))
    g.setAttribute('uv', new THREE.BufferAttribute(new Int16Array(this.uv), 2))
    g.setIndex(this.position.length / 4 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.index), 1) : new THREE.BufferAttribute(new Uint16Array(this.index), 1))
    g.computeBoundingSphere()
    return g
  }
}

const signed = (ring: readonly Point[]) => ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - z * ring[(i + 1) % ring.length][0], 0) / 2
/** A ring run the way round that has what it encloses on its left; a hole, on its right. */
const wound = (ring: readonly Point[], hole = false): Point[] => (signed(ring) > 0 === hole ? [...ring].reverse() : [...ring])

/** A ring moved inwards by `by`, corner for corner, or null where one of its sides would turn round. */
export function inset(ring: readonly Point[], by: number): Point[] | null {
  const n = ring.length
  const ways = ring.map(([x, z], i): Point => {
    const [dx, dz] = [ring[(i + 1) % n][0] - x, ring[(i + 1) % n][1] - z]
    const long = Math.hypot(dx, dz) || 1
    return [dx / long, dz / long]
  })
  const out = ring.map(([x, z], i): Point => {
    const [a, b] = [ways[(i + n - 1) % n], ways[i]]
    const [mx, mz] = [-a[1] - b[1], a[0] + b[0]]
    const square = mx * mx + mz * mz
    // Twice the distance at most: a corner sharper than that would run far off.
    const k = (2 * by) / Math.max(square, 1)
    return [x + mx * k, z + mz * k]
  })
  const turned = out.some(([x, z], i) => (out[(i + 1) % n][0] - x) * ways[i][0] + (out[(i + 1) % n][1] - z) * ways[i][1] <= 0.05)
  return turned || signed(out) > 0 !== signed(ring) > 0 ? null : out
}

/** Whether any two sides of these rings cross: a roof of them would fold over itself. */
export function crossed(rings: readonly (readonly Point[])[]): boolean {
  const sides = rings.flatMap((ring, k) => ring.map((p, i) => ({ k, i, n: ring.length, p, q: ring[(i + 1) % ring.length] })))
  // Too many corners to be looked at each against each while the page draws.
  if (sides.length > 160) return true
  const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  return sides.some((a, at) =>
    sides.slice(at + 1).some((b) => {
      if (a.k === b.k && (b.i === a.i + 1 || (a.i === 0 && b.i === a.n - 1))) return false
      return side(a.p, a.q, b.p) * side(a.p, a.q, b.q) < 0 && side(b.p, b.q, a.p) * side(b.p, b.q, a.q) < 0
    }),
  )
}

/** How steep a roof of tiles is: metres up for each metre in. */
const PITCH = 0.4

function roof(to: Faces, b: TownBuilding, outline: Point[], holes: Point[][], color: Rgb, wall: Rgb): number {
  const area = areaOf(outline)
  const { height } = b
  const flat = () => {
    to.level(outline, holes, height, color)
    return height
  }
  if (b.kind === 'hall' || area < 14 || height < 3.2 || height > 3 * Math.sqrt(area) || b.foot > 1) return flat()
  const plain = simplified([...outline, outline[0]], 0.7).slice(0, -1)
  if (plain.length === 4 && outline.length <= 6 && !holes.length) {
    const side = (i: number) => Math.hypot(plain[(i + 1) % 4][0] - plain[i][0], plain[(i + 1) % 4][1] - plain[i][1])
    const [s0, s1] = [(side(0) + side(2)) / 2, (side(1) + side(3)) / 2]
    const even = Math.min(side(0), side(2)) > 0.6 * s0 && Math.min(side(1), side(3)) > 0.6 * s1
    if (even && outline.length === 4) {
      // The ridge runs the long way, between the middles of the two short sides.
      const [p, q, r, s] = s0 >= s1 ? plain : [plain[1], plain[2], plain[3], plain[0]]
      const [long, wide] = [Math.max(s0, s1), Math.min(s0, s1)]
      const rise = Math.min((wide / 2) * PITCH, 5, height * 0.4)
      const eaves = height - rise
      const [m1, m0]: Point[] = [[(q[0] + r[0]) / 2, (q[1] + r[1]) / 2], [(s[0] + p[0]) / 2, (s[1] + p[1]) / 2]]
      const hipped = area > 260 || b.kind === 'monument' ? Math.min(0.5, wide / 2 / long) : 0
      const on = (k: number): Vec => [m0[0] + (m1[0] - m0[0]) * k, height, m0[1] + (m1[1] - m0[1]) * k]
      const [e, f] = [on(hipped), on(1 - hipped)]
      const at = ([x, z]: Point): Vec => [x, eaves, z]
      to.slope([at(p), at(q), f, e], color)
      to.slope([at(r), at(s), e, f], tinted(color, 0.97))
      for (const [a, c, top] of [[q, r, f], [s, p, e]] as const) {
        if (hipped) to.slope([at(a), at(c), top], color)
        else {
          const [dx, dz] = [c[0] - a[0], c[1] - a[1]]
          const l = Math.hypot(dx, dz) || 1
          to.gable(at(a), at(c), top, [dz / l, 0, -dx / l], wall)
        }
      }
      return eaves
    }
  }
  const around = [outline, ...holes].reduce((sum, ring) => sum + ring.reduce((s, [x, z], i) => s + Math.hypot(ring[(i + 1) % ring.length][0] - x, ring[(i + 1) % ring.length][1] - z), 0), 0)
  const net = area - holes.reduce((sum, h) => sum + areaOf(h), 0)
  for (let by = Math.min(7, (net / around) * 0.72); by > 0.8; by *= 0.55) {
    const rings = [outline, ...holes].map((ring) => inset(ring, by))
    if (rings.some((r) => r === null) || crossed(rings as Point[][])) continue
    const rise = Math.min(by * PITCH, height * 0.4)
    const eaves = height - rise
    ;[outline, ...holes].forEach((ring, k) => {
      const inner = rings[k]!
      ring.forEach(([x, z], i) => {
        const j = (i + 1) % ring.length
        to.slope([[x, eaves, z], [ring[j][0], eaves, ring[j][1]], [inner[j][0], height, inner[j][1]], [inner[i][0], height, inner[i][1]]], color)
      })
    })
    to.level(rings[0]!, rings.slice(1) as Point[][], height, tinted(color, 1.04))
    return eaves
  }
  return flat()
}

/** One as it looks from afar: a block of its colours, whose windows and roof nobody could tell. */
function bulk(to: Faces, b: TownBuilding, seed: number, walls: Rgb[], roofs: Rgb[]) {
  const outline = wound(b.outline)
  const holes = b.holes.map((h) => wound(h, true))
  const slender = b.height > 24 && b.height > 2.2 * Math.sqrt(areaOf(b.outline))
  // Windows take some of a wall's light.
  const wall = tinted(b.kind === 'monument' || slender ? rgbOf(STONE) : walls[Math.floor(chance(seed) * walls.length)], 0.98)
  to.level(outline, holes, b.height, slender ? wall : b.kind === 'hall' ? HALL : roofs[Math.floor(chance(seed + 0.25) * roofs.length)])
  for (const ring of [outline, ...holes]) ring.forEach((p, i) => to.wall(p, ring[(i + 1) % ring.length], footOf(b), b.height, wall, null))
}
/** Where its walls begin: on sloping ground, at the lowest of it. */
const footOf = ({ foot, sunk = 0 }: TownBuilding) => (foot > 0 ? foot : -sunk)

function building(to: Faces, b: TownBuilding, seed: number, walls: Rgb[], roofs: Rgb[]) {
  const outline = wound(b.outline)
  const holes = b.holes.map((h) => wound(h, true))
  const dice = chance(seed)
  const area = areaOf(b.outline)
  const slender = b.height > 24 && b.height > 2.2 * Math.sqrt(area)
  const stone = b.kind === 'monument' || slender
  const wall = tinted(stone ? rgbOf(STONE) : walls[Math.floor(dice * walls.length)], 1.06 + chance(seed + 0.5) * 0.1)
  const cover = tinted(roofs[Math.floor(chance(seed + 0.25) * roofs.length)], 0.93 + chance(seed + 0.75) * 0.1)
  const eaves = roof(to, b, outline, holes, slender ? tinted(wall, 0.94) : b.kind === 'hall' ? tinted(HALL, 0.94 + dice * 0.1) : cover, wall)
  const windows = stone || b.height < 2.8 || area < 18 ? null : { from: b.kind === 'hall' ? 1 : Math.round(b.foot / BAY), shift: Math.floor(dice * 97) % SHOWN }
  const foot = footOf(b)
  for (const ring of [outline, ...holes])
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      if (foot < -BASE) to.wall(p, q, foot, 0, tinted(wall, 0.78), null)
      to.wall(p, q, foot < -BASE ? 0 : foot, eaves, wall, windows)
    })
}

/** One building by itself, for its picture. */
export function pictureOf(b: TownBuilding, index: number, { walls = WALLS, roofs = ROOFS }: Partial<SurroundingsModel> = {}): THREE.Mesh {
  materials ??= made()
  const faces = new Faces(boxOf(b.outline).middle)
  building(faces, b, index + 1, walls.map(rgbOf), roofs.map(rgbOf))
  const mesh = new THREE.Mesh(faces.made() ?? new THREE.BufferGeometry(), materials.solid)
  mesh.scale.setScalar(1 / STEPS)
  return mesh
}

/** A round top on a stem: as few faces as still read as a tree. */
function treeShape() {
  const crown = new THREE.IcosahedronGeometry(1, 0).scale(1, 1.12, 1).translate(0, 1.75, 0)
  const stem = new THREE.CylinderGeometry(0.1, 0.13, 0.9, 4, 1, true).toNonIndexed().translate(0, 0.45, 0)
  const parts = [[crown, '#ffffff'], [stem, '#b98f73']] as const
  const g = new THREE.BufferGeometry()
  const n = parts.reduce((sum, [p]) => sum + p.attributes.position.count, 0)
  const [position, normal, color] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3)]
  let at = 0
  for (const [part, tint] of parts) {
    position.set(part.attributes.position.array, at * 3)
    normal.set(part.attributes.normal.array, at * 3)
    for (let i = 0; i < part.attributes.position.count; i++) color.set(rgbOf(tint), (at + i) * 3)
    at += part.attributes.position.count
    part.dispose()
  }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  return g
}

/* ---------------------------------------------------------------- */
/*  All of it                                                         */
/* ---------------------------------------------------------------- */
interface Square {
  /** The part of the town it is of (`Piece`), and whether it is that as it looks from afar. */
  of: string
  afar: boolean
  middle: Point
  town: Town
  buildings: number[]
  grounds: TownGround[]
  ways: TownWay[]
  trees: Point[]
}

/** Every part of a town in squares of so many metres, with what stands or begins in each. */
function squaresOf(of: string, town: Town): Square[] {
  const squares = new Map<string, Square>()
  const squareOf = ([x, z]: Point) => {
    const [i, k] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)]
    const key = `${i}/${k}`
    let square = squares.get(key)
    if (!square) squares.set(key, (square = { of, afar: false, middle: [(i + 0.5) * SQUARE, (k + 0.5) * SQUARE], town, buildings: [], grounds: [], ways: [], trees: [] }))
    return square
  }
  town.buildings.forEach(({ outline }, i) => squareOf(boxOf(outline).middle).buildings.push(i))
  for (const ground of town.grounds) squareOf(boxOf(ground.outline).middle).grounds.push(ground)
  for (const way of town.ways) squareOf(boxOf(way.points).middle).ways.push(way)
  for (const tree of town.trees) squareOf(tree).trees.push(tree)
  return [...squares.values()]
}

/** The land itself: its squares in blocks of so many, each a mesh, with an upright edge where nobody knows how it goes on. */
function landOf(land: Relief): THREE.Group {
  const group = new THREE.Group()
  const foot = land.low - UNDER
  const ground = steeper(mats().ground)
  for (let k0 = 0; k0 < land.deep - 1; k0 += LAND)
    for (let i0 = 0; i0 < land.wide - 1; i0 += LAND) {
      const [mx, mz] = land.crossing(i0 + LAND / 2, k0 + LAND / 2)
      const position: number[] = []
      const normal: number[] = []
      const index: number[] = []
      const known = new Map<number, number>()
      const corner = (i: number, k: number) => {
        const key = k * land.wide + i
        let at = known.get(key)
        if (at === undefined) {
          const [x, z] = land.crossing(i, k)
          known.set(key, (at = position.length / 3))
          position.push(x - mx, land.at(x, z), z - mz)
          normal.push(...land.normal(x, z))
        }
        return at
      }
      for (let k = k0; k < Math.min(k0 + LAND, land.deep - 1); k++)
        for (let i = i0; i < Math.min(i0 + LAND, land.wide - 1); i++) {
          if (!land.whole(i, k)) continue
          const [a, b, c, d] = [corner(i, k), corner(i + 1, k), corner(i, k + 1), corner(i + 1, k + 1)]
          index.push(a, d, b, a, c, d)
          for (const [di, dk, p, q] of [[0, -1, [i + 1, k], [i, k]], [0, 1, [i, k + 1], [i + 1, k + 1]], [-1, 0, [i, k], [i, k + 1]], [1, 0, [i + 1, k + 1], [i + 1, k]]] as const) {
            if (land.whole(i + di, k + dk)) continue
            const from = position.length / 3
            const [[px, pz], [qx, qz]] = [land.crossing(p[0], p[1]), land.crossing(q[0], q[1])]
            const [nx, nz] = [(px + qx) / 2 - land.crossing(i + 0.5, k + 0.5)[0], (pz + qz) / 2 - land.crossing(i + 0.5, k + 0.5)[1]]
            const long = Math.hypot(nx, nz)
            for (const [x, z] of [[px, pz], [qx, qz]]) {
              position.push(x - mx, land.at(x, z), z - mz, x - mx, foot, z - mz)
              for (let n = 0; n < 2; n++) normal.push(nx / long, 0, nz / long)
            }
            index.push(from, from + 1, from + 3, from, from + 3, from + 2)
          }
        }
      if (!index.length) continue
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
      geometry.setIndex(index)
      const mesh = new THREE.Mesh(geometry, ground)
      mesh.position.set(mx, 0, mz)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.raycast = () => {}
      group.add(mesh)
    }
  return group
}

export class TownView {
  readonly group = new THREE.Group()
  /** Squares still to be made, the last first, and the one that is being made. */
  private left: Square[] = []
  private making: { square: Square; steps: Generator<void> } | null = null
  private rising: { object: THREE.Object3D; scale: number; at: number }[] = []
  /** What is drawn of each part, as it is and as it looks from afar. */
  private readonly near = new Map<string, THREE.Group>()
  private readonly afar = new Map<string, THREE.Group>()
  private readonly walls: Rgb[]
  private readonly roofs: Rgb[]
  private readonly tree = treeShape()
  private readonly from: Point
  private night = -1
  /** The land it lies on; level, without it. */
  private land: Relief | null = null
  private ground: THREE.Group | null = null

  constructor({ walls = WALLS, roofs = ROOFS }: Partial<SurroundingsModel> = {}, from: Point = [0, 0]) {
    this.walls = walls.map(rgbOf)
    this.roofs = roofs.map(rgbOf)
    this.from = from
    this.group.name = 'town'
  }

  /** Lays the town on the land, which is drawn with it; before any of it is shown. */
  lie(land: Relief | null) {
    if (this.ground) this.drop(this.ground)
    this.land = land
    this.ground = land && landOf(land)
    if (this.ground) this.group.add(this.ground)
  }

  private queue(squares: Square[], from: Readonly<Point>) {
    const far = ({ middle }: Square) => Math.hypot(middle[0] - from[0], middle[1] - from[1])
    // What it looks like from afar is there before any part of it is there with all there is to it.
    this.left = [...this.left, ...squares].sort((a, b) => Number(a.afar) - Number(b.afar) || far(b) - far(a))
  }

  /** Draws a town as it looks from afar, each of its squares by itself. */
  show(city: City) {
    this.queue([...city.squares.values()].map(({ key, middle, far: town }) => ({ of: key, afar: true, middle, town, buildings: town.buildings.map((_, i) => i), grounds: town.grounds, ways: town.ways, trees: [] })), this.from)
  }

  /** Draws the parts of the town that are there, and no others: those nearest to a point first. */
  keep(pieces: ReadonlyMap<string, Piece>, from: Readonly<Point> = this.from) {
    for (const [key, group] of this.near) {
      if (pieces.has(key)) continue
      this.near.delete(key)
      this.left = this.left.filter((square) => square.afar || square.of !== key)
      if (this.making && !this.making.square.afar && this.making.square.of === key) this.making = null
      this.drop(group)
      const instead = this.afar.get(key)
      if (instead) instead.visible = true
    }
    const fresh: Square[] = []
    for (const [key, { town, middle }] of pieces) {
      if (this.near.has(key)) continue
      const group = new THREE.Group()
      this.near.set(key, group)
      this.group.add(group)
      if (middle) {
        // The whole of a square at once: the moment it is there, the view from afar goes.
        fresh.push({ of: key, afar: false, middle, town, buildings: town.buildings.map((_, i) => i), grounds: town.grounds, ways: town.ways, trees: town.trees })
      } else fresh.push(...squaresOf(key, town))
    }
    if (fresh.length) this.queue(fresh, from)
  }

  private drop(group: THREE.Object3D) {
    group.removeFromParent()
    group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      // The shape of a tree is every square's.
      if (o instanceof THREE.Mesh && o.geometry !== this.tree) o.geometry.dispose()
    })
    this.rising = this.rising.filter(({ object }) => object.parent !== group)
  }

  get done() {
    return !this.left.length && !this.making && !this.rising.length
  }

  private add(to: THREE.Group, object: THREE.Object3D, rises: boolean) {
    to.add(object)
    if (!rises) return
    const scale = object.scale.y
    object.scale.y = scale * 1e-3
    this.rising.push({ object, scale, at: 0 })
  }

  /** Makes a square, a little at a time: it is there once all of it is. */
  private *build({ of, afar, middle, town, buildings, grounds, ways, trees }: Square) {
    materials ??= made()
    let group = (afar ? this.afar : this.near).get(of)
    if (!group) {
      this.afar.set(of, (group = new THREE.Group()))
      this.group.add(group)
    }
    const instead = afar ? undefined : this.afar.get(of)
    // What takes the place of something stands as high as that did.
    const still = reducedMotion() || !!instead
    const { land } = this
    const level = land?.at(...middle) ?? 0
    const solid = new Faces(middle, level)
    for (const i of buildings) {
      solid.base = town.buildings[i].ground ?? 0
      ;(afar ? bulk : building)(solid, town.buildings[i], i + 1, this.walls, this.roofs)
      yield
    }
    const lying = new Faces(middle, level, !!land)
    const lay = (kind: keyof typeof FLAT, outline: Point[], holes: Point[][]) => {
      const [color, y] = FLAT[kind]
      if (land) lying.lay(outline, holes, y * APART, rgbOf(color), land)
      else lying.level(outline, holes, y, rgbOf(color))
    }
    for (const { kind, outline, holes } of grounds) {
      lay(kind, outline, holes)
      yield
    }
    for (const { kind, points, width } of ways) {
      const strip = stripOf(points, width)
      if (strip.length > 2) lay(kind, strip, [])
      yield
    }
    for (const [faces, material] of [[solid, materials.solid], [lying, materials.flat]] as const) {
      const geometry = faces.made()
      if (!geometry) continue
      const mesh = new THREE.Mesh(geometry, material)
      // Things that reach out of their square reach out of its middle's 16 bits only past half a kilometre.
      mesh.position.set(middle[0], level, middle[1])
      mesh.scale.setScalar(1 / STEPS)
      mesh.castShadow = faces === solid
      mesh.receiveShadow = true
      mesh.raycast = () => {}
      this.add(group, mesh, faces === solid && !still)
    }
    if (trees.length) {
      const mesh = new THREE.InstancedMesh(this.tree, materials.tree, trees.length)
      const [matrix, turn, color] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Color()]
      const up = new THREE.Vector3(0, 1, 0)
      trees.forEach(([x, z], i) => {
        const size = 1.7 + chance(x * 0.37 + z * 0.71) * 1.5
        turn.setFromAxisAngle(up, chance(x + z) * 7)
        matrix.compose(new THREE.Vector3(x - middle[0], land ? land.at(x, z) - level : 0, z - middle[1]), turn, new THREE.Vector3(size, size * (1 + chance(x - z) * 0.35), size))
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color.set(CROWNS[Math.floor(chance(x * 1.3 - z) * CROWNS.length)]))
      })
      mesh.position.set(middle[0], level, middle[1])
      mesh.castShadow = mesh.receiveShadow = true
      mesh.raycast = () => {}
      mesh.computeBoundingSphere()
      this.add(group, mesh, !still)
    }
    if (instead) instead.visible = false
  }

  private chosen: THREE.Mesh | null = null
  /** Shows one of its buildings in the colour of a pick, or none. */
  choose(b: TownBuilding | undefined) {
    if (this.chosen) {
      this.group.remove(this.chosen)
      this.chosen.geometry.dispose()
      this.chosen = null
    }
    if (!b) return
    const [middle, outline] = [boxOf(b.outline).middle, wound(b.outline)]
    const faces = new Faces(middle)
    const blue = rgbOf('#3f6df2')
    for (const ring of [outline, ...b.holes.map((h) => wound(h, true))]) ring.forEach((p, i) => faces.wall(p, ring[(i + 1) % ring.length], footOf(b), b.height, blue, null))
    faces.level(outline, b.holes, b.height, blue)
    this.chosen = new THREE.Mesh(faces.made() ?? new THREE.BufferGeometry(), (chosenMat ??= new THREE.MeshBasicMaterial({ color: '#3f6df2', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })))
    this.chosen.position.set(middle[0], b.ground ?? 0, middle[1])
    this.chosen.scale.setScalar(1 / STEPS)
    this.chosen.raycast = () => {}
    this.group.add(this.chosen)
  }

  update(dt: number) {
    if (this.land) steep.value += ((useStore.getState().sunStudy ? 1 : STEEPER) - steep.value) * (reducedMotion() ? 1 : 1 - Math.exp(-dt * 5))
    const until = performance.now() + BUDGET
    // A square does not take the place of its view from afar while that still rises.
    const next = () => {
      const square = this.left.at(-1)
      return square && (square.afar || !this.afar.size || !this.rising.length) ? { square: this.left.pop()!, steps: this.build(square) } : null
    }
    while ((this.making ??= next()) && performance.now() < until) if (this.making.steps.next().done) this.making = null
    if (this.rising.length) {
      for (const it of this.rising) {
        it.at = Math.min(1, it.at + dt / RISE)
        it.object.scale.y = it.scale * Math.max(1e-3, 1 - (1 - it.at) ** 4)
      }
      this.rising = this.rising.filter((it) => it.at < 1)
    }
    if (materials && this.night !== sky.night) {
      this.night = sky.night
      materials.solid.emissiveIntensity = sky.night * 0.9
    }
  }

  /** Lets go of everything; shown and kept again, it is there again, as where effects run twice. */
  dispose() {
    this.choose(undefined)
    this.lie(null)
    for (const group of [...this.near.values(), ...this.afar.values()]) this.drop(group)
    this.near.clear()
    this.afar.clear()
    this.tree.dispose()
    this.left = []
    this.making = null
    this.rising = []
  }
}
