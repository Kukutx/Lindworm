import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BLOCK_HX, BLOCK_HZ, COLS, LAYOUTS, PITCH_X, PITCH_Z, ROAD_W, ROWS, SITES, SITE_BLOCKS, SITE_ORDER, blockCentre } from '../data/sites'
import type { SiteId } from '../types'
import { tiledBox } from '../../../scene/kit'
import { C, mats } from '../../../scene/materials'
import { containerGeo, trailerGeo, treeGeo } from './models'

/* ---------------------------------------------------------------- */
/*  Small builders                                                    */
/* ---------------------------------------------------------------- */
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

const mat4 = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, ry), _s.set(sx, sy, sz))

/** Deterministic hash → [0, 1) so the city never reshuffles between loads. */
const hash = (a: number, b = 0, c = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
  return v - Math.floor(v)
}

class Instances {
  private m: THREE.Matrix4[] = []
  private c: THREE.Color[] = []
  add(matrix: THREE.Matrix4, color?: string) {
    this.m.push(matrix)
    if (color) this.c.push(new THREE.Color(color))
  }
  build(geo: THREE.BufferGeometry, material: THREE.Material, cast = true, receive = true) {
    const mesh = new THREE.InstancedMesh(geo, material, this.m.length)
    this.m.forEach((mm, i) => mesh.setMatrixAt(i, mm))
    if (this.c.length === this.m.length) this.c.forEach((cc, i) => mesh.setColorAt(i, cc))
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    mesh.computeBoundingSphere()
    return mesh
  }
}

/** Painted ground markings: every line in the city is one instanced quad. */
class Marks extends Instances {
  seg(x1: number, z1: number, x2: number, z2: number, w: number, color: string) {
    const len = Math.hypot(x2 - x1, z2 - z1)
    this.add(mat4((x1 + x2) / 2, 0, (z1 + z2) / 2, Math.atan2(-(z2 - z1), x2 - x1), len, 1, w), color)
  }
  rect(cx: number, cz: number, w: number, d: number, lw: number, color: string) {
    const [hx, hz] = [w / 2, d / 2]
    this.seg(cx - hx - lw / 2, cz - hz, cx + hx + lw / 2, cz - hz, lw, color)
    this.seg(cx - hx - lw / 2, cz + hz, cx + hx + lw / 2, cz + hz, lw, color)
    this.seg(cx - hx, cz - hz, cx - hx, cz + hz, lw, color)
    this.seg(cx + hx, cz - hz, cx + hx, cz + hz, lw, color)
  }
  dashed(x1: number, z1: number, x2: number, z2: number, w: number, dash: number, gap: number, color: string, skip?: (x: number, z: number) => boolean) {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const [ux, uz] = [(x2 - x1) / len, (z2 - z1) / len]
    for (let d = 0; d + dash <= len; d += dash + gap) {
      const [ax, az] = [x1 + ux * d, z1 + uz * d]
      if (skip?.(ax + (ux * dash) / 2, az + (uz * dash) / 2)) continue
      this.seg(ax, az, ax + ux * dash, az + uz * dash, w, color)
    }
  }
}

const YELLOW = '#f3b33d'
const YELLOW_SOFT = '#f6cf86'
const WHITE = '#ffffff'

function roundedRect(w: number, d: number, r: number) {
  const s = new THREE.Shape()
  const [x, y] = [-w / 2, -d / 2]
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + d - r)
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d)
  s.lineTo(x + r, y + d)
  s.quadraticCurveTo(x, y + d, x, y + d - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  const g = new THREE.ShapeGeometry(s, 6)
  g.rotateX(-Math.PI / 2)
  return g
}

function flatMesh(geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(x, y, z)
  m.receiveShadow = true
  return m
}

/* ---------------------------------------------------------------- */
/*  The city                                                          */
/* ---------------------------------------------------------------- */
export const ROAD_XS = [...COLS.map((c) => c * PITCH_X - PITCH_X / 2), COLS[COLS.length - 1] * PITCH_X + PITCH_X / 2]
export const ROAD_ZS = [...ROWS.map((r) => r * PITCH_Z - PITCH_Z / 2), ROWS[ROWS.length - 1] * PITCH_Z + PITCH_Z / 2]
const X_MIN = ROAD_XS[0] - 60
const X_MAX = ROAD_XS[ROAD_XS.length - 1] + 60
const Z_MIN = ROAD_ZS[0] - 60
const Z_MAX = ROAD_ZS[ROAD_ZS.length - 1] + 60

export function buildStaticWorld() {
  const M = mats()
  const root = new THREE.Group()
  const marks = new Marks()
  const trees = { a: new Instances(), b: new Instances() }
  const posts = new Instances()
  const panels = new Instances()
  const rails = new Instances()
  const walls = new Instances()
  const trailers = new Instances()
  const boxes: Record<string, Instances> = { [C.blue]: new Instances(), [C.teal]: new Instances(), '#eef0f6': new Instances(), '#3b6bee': new Instances() }
  const towers: THREE.BufferGeometry[] = []
  const sheds: THREE.BufferGeometry[] = []
  const shedRoofs: THREE.BufferGeometry[] = []
  const lawns: THREE.BufferGeometry[] = []
  const pads: THREE.BufferGeometry[] = []
  const yards: THREE.BufferGeometry[] = []
  const aprons: THREE.BufferGeometry[] = []

  const tree = (x: number, z: number, seedN: number) => {
    const s = 0.82 + hash(seedN, x, z) * 0.45
    trees[hash(seedN + 3, z, x) > 0.62 ? 'b' : 'a'].add(mat4(x, 0, z, hash(seedN + 1, x) * 6.28, s, s * (0.92 + hash(seedN + 2, z) * 0.2), s))
  }
  const lawn = (x: number, z: number, w: number, d: number, r = 1.2) => {
    const g = roundedRect(w, d, Math.min(r, w / 2, d / 2))
    g.translate(x, 0, z)
    lawns.push(g)
  }
  const plane = (list: THREE.BufferGeometry[], x: number, z: number, w: number, d: number, r = 0.6) => {
    const g = roundedRect(w, d, r)
    g.translate(x, 0, z)
    list.push(g)
  }
  /** Chain-link run between two points, leaving out any gap intervals (measured along the run). */
  const fence = (x1: number, z1: number, x2: number, z2: number, gaps: [number, number][] = []) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const [ux, uz] = [(x2 - x1) / len, (z2 - z1) / len]
    const ry = Math.atan2(-uz, ux)
    const bay = 3.2
    const n = Math.round(len / bay)
    const step = len / n
    const open = (d: number) => gaps.some(([a, b]) => d > a && d < b)
    for (let i = 0; i <= n; i++) {
      const d = i * step
      if (!open(d - 0.01) || !open(d + 0.01)) posts.add(mat4(x1 + ux * d, 0.95, z1 + uz * d, ry, 0.09, 1.9, 0.09))
      if (i < n && !open(d + step / 2)) {
        const [mx, mz] = [x1 + ux * (d + step / 2), z1 + uz * (d + step / 2)]
        panels.add(mat4(mx, 0.98, mz, ry, step, 1.64, 1))
        rails.add(mat4(mx, 1.84, mz, ry, step, 0.06, 0.06))
      }
    }
  }
  /** Precast concrete boundary wall. */
  const boundary = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const [ux, uz] = [(x2 - x1) / len, (z2 - z1) / len]
    const ry = Math.atan2(-uz, ux)
    const n = Math.round(len / 4)
    const step = len / n
    for (let i = 0; i < n; i++) walls.add(mat4(x1 + ux * (i + 0.5) * step, 0.75, z1 + uz * (i + 0.5) * step, ry, step - 0.14, 1.5, 0.34))
  }
  const tower = (x: number, z: number, w: number, h: number, d: number) => {
    const g = tiledBox(w, h, d, 3.1, 3.2)
    const uv = g.attributes.uv as THREE.BufferAttribute
    // roof and underside read as plain wall, not windows
    for (let i = 8; i < 16; i++) uv.setXY(i, 0.04, 0.04)
    g.translate(x, h / 2, z)
    towers.push(g)
    const cap = new THREE.BoxGeometry(w * 0.42, 0.9, d * 0.42)
    const cuv = cap.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < cuv.count; i++) cuv.setXY(i, 0.04, 0.04)
    cap.translate(x + w * 0.12, h + 0.45, z - d * 0.1)
    towers.push(cap)
  }
  const shed = (x: number, z: number, w: number, d: number, h: number) => {
    const body = tiledBox(w, h, d, 0.5)
    body.translate(x, h / 2, z)
    sheds.push(body)
    const rise = 1.5
    const a = Math.atan2(rise, d / 2)
    for (const s of [-1, 1]) {
      const slab = tiledBox(w + 0.6, 0.16, (d / 2 + 0.35) / Math.cos(a), 0.5)
      slab.rotateX(s * a)
      slab.translate(x, h + rise / 2 + 0.02, z + (s * (d / 2 + 0.35)) / 2)
      shedRoofs.push(slab)
    }
    const end = new THREE.BufferGeometry()
    const [xr, xl] = [x + w / 2, x - w / 2]
    const p = [xr, h, z + d / 2, xr, h, z - d / 2, xr, h + rise, z, xl, h, z - d / 2, xl, h, z + d / 2, xl, h + rise, z]
    end.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    end.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0.5), 2))
    end.setIndex([0, 1, 2, 3, 4, 5])
    end.computeVertexNormals()
    sheds.push(end)
  }
  const parking = (x: number, z: number, n: number, alongX = true) => {
    for (let i = 0; i <= n; i++) {
      if (alongX) marks.seg(x + i * 2.8, z - 2.6, x + i * 2.8, z + 2.6, 0.12, WHITE)
      else marks.seg(x - 2.6, z + i * 2.8, x + 2.6, z + i * 2.8, 0.12, WHITE)
    }
    if (alongX) marks.seg(x, z - 2.6, x + n * 2.8, z - 2.6, 0.12, WHITE)
    else marks.seg(x - 2.6, z, x - 2.6, z + n * 2.8, 0.12, WHITE)
  }

  /* ---------- ground, roads, markings ---------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), M.ground)
  ground.position.y = -0.02
  ground.receiveShadow = true
  root.add(ground)

  const roadGeos: THREE.BufferGeometry[] = []
  for (const x of ROAD_XS) roadGeos.push(new THREE.PlaneGeometry(ROAD_W, Z_MAX - Z_MIN).rotateX(-Math.PI / 2).translate(x, 0, (Z_MIN + Z_MAX) / 2))
  for (const z of ROAD_ZS) roadGeos.push(new THREE.PlaneGeometry(X_MAX - X_MIN, ROAD_W).rotateX(-Math.PI / 2).translate((X_MIN + X_MAX) / 2, 0, z))
  root.add(flatMesh(mergeGeometries(roadGeos)!, M.road, 0, 0.0, 0))

  const nearX = (x: number) => ROAD_XS.some((r) => Math.abs(r - x) < ROAD_W / 2 + 3.2)
  const nearZ = (z: number) => ROAD_ZS.some((r) => Math.abs(r - z) < ROAD_W / 2 + 3.2)
  for (const x of ROAD_XS) {
    marks.dashed(x, Z_MIN, x, Z_MAX, 0.22, 2.6, 3.4, WHITE, (_x, z) => nearZ(z))
    for (const s of [-1, 1]) marks.dashed(x + s * 5.55, Z_MIN, x + s * 5.55, Z_MAX, 0.14, 11, 0.001, WHITE, (_x, z) => ROAD_ZS.some((r) => Math.abs(r - z) < ROAD_W / 2 + 5.6))
  }
  for (const z of ROAD_ZS) {
    marks.dashed(X_MIN, z, X_MAX, z, 0.22, 2.6, 3.4, WHITE, (x) => nearX(x))
    for (const s of [-1, 1]) marks.dashed(X_MIN, z + s * 5.55, X_MAX, z + s * 5.55, 0.14, 11, 0.001, WHITE, (x) => ROAD_XS.some((r) => Math.abs(r - x) < ROAD_W / 2 + 5.6))
  }
  // zebra crossings on every approach
  for (const x of ROAD_XS) {
    for (const z of ROAD_ZS) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const o = -4.5 + i * 1.5
          marks.seg(x + o, z + s * (ROAD_W / 2 + 1.3), x + o, z + s * (ROAD_W / 2 + 3.5), 0.75, WHITE)
          marks.seg(x + s * (ROAD_W / 2 + 1.3), z + o, x + s * (ROAD_W / 2 + 3.5), z + o, 0.75, WHITE)
        }
      }
    }
  }

  /* ---------- blocks ---------- */
  const blockGeo = roundedRect(BLOCK_HX * 2, BLOCK_HZ * 2, 3.2)
  const blocks = new Instances()
  for (const col of [COLS[0] - 1, ...COLS, COLS[COLS.length - 1] + 1]) {
    for (const row of [ROWS[0] - 1, ...ROWS, ROWS[ROWS.length - 1] + 1]) {
      const [cx, cz] = blockCentre(col, row)
      const inside = COLS.includes(col) && ROWS.includes(row)
      if (inside) blocks.add(mat4(cx, 0.012, cz))
      if (SITE_BLOCKS.has(`${cx},${cz}`)) continue
      if (inside) filler(col, row, cx, cz)
      else skyline(col, row, cx, cz)
    }
  }
  root.add(blocks.build(blockGeo, M.sidewalk, false))

  function filler(col: number, row: number, cx: number, cz: number) {
    const kind = Math.floor(hash(col, row, 5) * 4)
    const key = `${col},${row}`
    const forced: Record<string, number> = { '1,0': 0, '1,1': 2, '0,2': 1, '-1,2': 3, '0,-1': 1, '1,-1': 0, '-1,-1': 2, '1,3': 1, '2,2': 3, '2,3': 1 }
    const k = forced[key] ?? kind
    plane(yards, cx, cz, BLOCK_HX * 2 - 5, BLOCK_HZ * 2 - 5, 2)
    if (k === 0) {
      // office quarter
      const cells: [number, number][] = [[-24, -20], [0, -22], [24, -18], [-22, 14], [6, 16], [27, 12]]
      cells.forEach(([dx, dz], i) => {
        const w = 12 + hash(col, row, i) * 8
        const d = 11 + hash(row, col, i + 9) * 7
        const h = 8 + Math.floor(hash(col + i, row, 3) * 6) * 3.2
        tower(cx + dx, cz + dz, w, h, d)
      })
      lawn(cx - 4, cz - 2, 60, 5)
      for (let i = 0; i < 9; i++) tree(cx - 32 + i * 7.2 + hash(i, col) * 2, cz - 2 + hash(i, row) * 1.6 - 0.8, i + col * 7)
    } else if (k === 1) {
      // light-industrial sheds and a trailer park
      shed(cx - 16, cz - 16, 26, 16, 6.2)
      shed(cx + 20, cz - 18, 18, 12, 5.2)
      parking(cx - 30, cz + 6, 10)
      parking(cx + 4, cz + 6, 10)
      parking(cx - 30, cz + 20, 10)
      for (let i = 0; i < 5; i++) trailers.add(mat4(cx + 6.4 + i * 5.6, 0, cz + 21, Math.PI, 1, 1, 1))
      lawn(cx - 20, cz - 4.5, 34, 4)
      for (let i = 0; i < 5; i++) tree(cx - 34 + i * 7, cz - 4.5, i + row * 5)
      for (let i = 0; i < 4; i++) tree(cx + 10 + i * 7, cz - 7 + hash(i) * 1.5, i + 40)
    } else if (k === 2) {
      // container terminal
      const palette = [C.blue, C.teal, '#eef0f6', '#3b6bee']
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) {
          const stack = 1 + Math.floor(hash(col + r, row + c, 2) * 3)
          for (let s = 0; s < stack; s++) {
            const color = palette[Math.floor(hash(r, c, s + col) * palette.length)]
            boxes[color].add(mat4(cx - 28 + c * 7.2, s * 2.59, cz - 24 + r * 6.4, hash(r, c, s) * 0.04 - 0.02))
          }
        }
      }
      shed(cx + 22, cz + 18, 22, 14, 5.6)
      parking(cx - 32, cz + 20, 12)
      for (let i = 0; i < 4; i++) trailers.add(mat4(cx - 30.6 + i * 5.6, 0, cz + 20, 0))
      lawn(cx + 24, cz - 2, 24, 4)
      for (let i = 0; i < 4; i++) tree(cx + 14 + i * 6.5, cz - 2, i + 80)
    } else {
      // pocket park with a couple of mid-rises
      lawn(cx - 10, cz + 6, 46, 40, 6)
      for (let i = 0; i < 22; i++) tree(cx - 30 + hash(i, col, 1) * 40, cz - 12 + hash(i, row, 2) * 36, i + 120)
      tower(cx + 26, cz - 18, 14, 17.6, 14)
      tower(cx + 26, cz + 14, 14, 11.2, 18)
      tower(cx - 20, cz - 26, 26, 8, 10)
    }
  }

  function skyline(col: number, row: number, cx: number, cz: number) {
    // Only the edge facing the city is ever on screen; keep it cheap.
    const n = 3 + Math.floor(hash(col, row) * 3)
    for (let i = 0; i < n; i++) {
      const w = 12 + hash(col, row, i) * 10
      const d = 12 + hash(row, col, i) * 8
      const h = 7 + Math.floor(hash(col * 3 + i, row * 5) * 7) * 3.2
      tower(cx - 28 + hash(i, col, row) * 56, cz - 24 + hash(i + 4, row, col) * 48, w, h, d)
    }
    for (let i = 0; i < 6; i++) tree(cx - 34 + hash(i, col * 2, row) * 68, cz - 30 + hash(i, row * 3, col) * 60, i + 200)
  }

  /* ---------- managed sites ---------- */
  for (const id of SITE_ORDER) siteGrounds(id)

  function siteGrounds(id: SiteId) {
    const L = LAYOUTS[id]
    const [ox, oz] = SITES[id].origin
    const X = (x: number) => ox + x
    const Z = (z: number) => oz + z
    plane(yards, ox, oz, BLOCK_HX * 2 - 3, BLOCK_HZ * 2 - 3, 2.4)

    // truck bays, the door line and staging slots
    const frontBays = L.bays.filter((b) => b.sideZ === undefined)
    const sideBays = L.bays.filter((b) => b.sideZ !== undefined)
    const bx = frontBays.map((b) => b.x)
    plane(aprons, X((Math.min(...bx) + Math.max(...bx)) / 2), Z(L.zBay + 1.6), Math.max(...bx) - Math.min(...bx) + 9, 17, 1.6)
    for (const bay of frontBays) marks.rect(X(bay.x), Z(L.zBay + 0.2), 3.6, 10.2, 0.12, YELLOW)
    if (sideBays.length) {
      // bays along the right-hand wall, trucks nose-out toward +x
      const sz = sideBays.map((b) => b.sideZ!)
      const [z0, z1] = [Math.min(...sz), Math.max(...sz)]
      plane(aprons, X(sideBays[0].x + 1.6), Z((z0 + z1) / 2), 17, z1 - z0 + 9, 1.6)
      for (const bay of sideBays) marks.rect(X(bay.x + 0.2), Z(bay.sideZ!), 10.2, 3.6, 0.12, YELLOW)
      marks.dashed(X(L.x1 + 5.9), Z(z0 - 5.5), X(L.x1 + 5.9), Z(z1 + 4), 0.14, 0.95, 0.85, YELLOW)
    }
    const xs = L.doors
    // a raised dock carries its own yellow lip instead of a painted door line
    if (!L.platform) marks.dashed(X(Math.min(...xs) - 5.5), Z(L.zf + 5.9), X(Math.max(...xs) + 5.5), Z(L.zf + 5.9), 0.14, 0.95, 0.85, YELLOW)
    L.slots.forEach((s, i) => {
      if (hash(i, ox, oz) > 0.25) marks.rect(X(s.p[0]), Z(s.p[1]), 1.9, 1.7, 0.07, YELLOW_SOFT)
    })
    // spare slots so the staging area reads as a grid
    const sx = Math.max(...xs) + 6
    if (SITES[id].style !== 'depot') for (let i = 0; i < 3; i++) marks.rect(X(sx + 5.2), Z(L.zf + 11.1 + i * 3), 1.9, 1.7, 0.07, YELLOW_SOFT)
    else {
      marks.rect(X(-3.5), Z(9.6), 7.4, 3.6, 0.1, YELLOW_SOFT)
      for (let i = 0; i < 2; i++) marks.rect(X(4 + i * 4.3), Z(13.6), 3.6, 5.6, 0.07, YELLOW_SOFT)
    }
    // lane guide through the yard
    marks.dashed(X(L.exitX + 5), Z(L.zLane + 2.6), X(L.gateX - (L.entry === 'front' ? 5 : 2)), Z(L.zLane + 2.6), 0.12, 1.6, 2.2, WHITE)

    // charger pad
    const cx = L.chargers.map((c) => c[0])
    const cz = L.chargers[0][1]
    const [c0, c1] = [Math.min(...cx) - 1.3, Math.max(...cx) + 1.3]
    if (!L.platform) plane(pads, X((c0 + c1) / 2), Z(cz + 1.7), c1 - c0, 5.4, 0.5)

    // perimeter: fence to the street, concrete at the back
    const edge = BLOCK_HX - 0.9
    const front = BLOCK_HZ - 2.4
    const gaps: [number, number][] = [[L.exitX - 4.6 + edge, L.exitX + 4.6 + edge]]
    if (L.entry === 'front') gaps.push([L.gateX - 4.6 + edge, L.gateX + 4.6 + edge])
    fence(X(-edge), Z(front), X(edge), Z(front), gaps)
    boundary(X(-edge), Z(-BLOCK_HZ + 1.2), X(edge), Z(-BLOCK_HZ + 1.2))
    boundary(X(-edge), Z(-BLOCK_HZ + 1.2), X(-edge), Z(front - 4))
    if (L.entry === 'front') fence(X(edge), Z(-BLOCK_HZ + 1.2), X(edge), Z(front))

    // green verge with street trees
    const verge = front + 1.5
    const segs: [number, number][] = []
    let from = -edge + 1
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
      segs.push([from, a - edge - 0.6])
      from = b - edge + 0.6
    }
    segs.push([from, edge - 1])
    for (const [a, b] of segs) {
      if (b - a < 3) continue
      lawn(X((a + b) / 2), Z(verge), b - a, 1.9, 0.9)
      const n = Math.max(1, Math.floor((b - a) / 7.5))
      for (let i = 0; i < n; i++) tree(X(a + ((i + 0.5) * (b - a)) / n), Z(verge), i + ox)
    }

    if (SITES[id].style === 'depot') {
      // Riverside opens straight onto the road on its right
      lawn(X(35.5), Z(-8), 5.5, 15, 2)
      tree(X(35.2), Z(-12.5), 1)
      tree(X(36.4), Z(-4.2), 3)
      lawn(X(34), Z(-27.5), 11, 9, 3)
      tree(X(31.6), Z(-28.5), 5)
      tree(X(36.6), Z(-26.2), 2)
      tree(X(33.6), Z(-24.6), 8)
      lawn(X(36), Z(6.5), 5, 8, 2)
      tree(X(36.2), Z(6.2), 6)
      lawn(X(-30), Z(-22), 14, 20, 3)
      for (let i = 0; i < 5; i++) tree(X(-34 + hash(i, 4) * 9), Z(-29 + i * 3.6), i + 9)
      for (let i = 0; i < 3; i++) trailers.add(mat4(X(-4 + i * 3.6), 0, Z(-29.4), 0))
      fence(X(edge), Z(L.zLane + 5.4), X(edge), Z(front))
    } else {
      // corner planting behind the building
      lawn(X(edge - 5.5), Z(-BLOCK_HZ + 6.5), 9, 8, 2.4)
      tree(X(edge - 6.6), Z(-BLOCK_HZ + 6), 11)
      tree(X(edge - 3.4), Z(-BLOCK_HZ + 8.4), 12)
      if (SITES[id].style === 'dc' || SITES[id].style === 'highbay') for (let i = 0; i < 3; i++) trailers.add(mat4(X(L.x1 + 4.4 + i * 3.6), 0, Z(L.zf - L.depth + 6.5), 0))
    }
  }

  /* ---------- bake ---------- */
  root.add(marks.build(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M.marks, false))
  const markMesh = root.children[root.children.length - 1]
  markMesh.position.y = 0.045
  if (yards.length) root.add(flatMesh(mergeGeometries(yards)!, M.yard, 0, 0.022, 0))
  if (aprons.length) root.add(flatMesh(mergeGeometries(aprons)!, M.apronDark, 0, 0.028, 0))
  if (lawns.length) root.add(flatMesh(mergeGeometries(lawns)!, M.lawn, 0, 0.034, 0))
  if (pads.length) root.add(flatMesh(mergeGeometries(pads)!, M.pad, 0, 0.036, 0))
  root.add(trees.a.build(treeGeo('a'), M.vc))
  root.add(trees.b.build(treeGeo('b'), M.vc))
  root.add(posts.build(new THREE.BoxGeometry(1, 1, 1), M.post))
  root.add(rails.build(new THREE.BoxGeometry(1, 1, 1), M.post, false))
  const mesh = panels.build(new THREE.PlaneGeometry(1, 1), M.fence, false, false)
  mesh.renderOrder = 2
  root.add(mesh)
  root.add(walls.build(new THREE.BoxGeometry(1, 1, 1), M.concrete))
  root.add(trailers.build(trailerGeo(), M.vc))
  for (const [color, inst] of Object.entries(boxes)) root.add(inst.build(containerGeo(color), M.vc))
  const solid = (list: THREE.BufferGeometry[], material: THREE.Material) => {
    if (!list.length) return
    const m = new THREE.Mesh(mergeGeometries(list)!, material)
    m.castShadow = true
    m.receiveShadow = true
    root.add(m)
  }
  solid(towers, M.windows)
  solid(sheds, M.greyRib)
  solid(shedRoofs, M.shedRoof)
  return root
}
