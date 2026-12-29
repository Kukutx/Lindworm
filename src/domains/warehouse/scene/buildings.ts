import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LAYOUTS, SITES } from '../data/sites'
import type { SiteId } from '../types'
import { prism, tiledBox } from '../../../scene/kit'
import { decalMat, mats, roofDecal, signDecal, tagDecal } from '../../../scene/materials'
import { hvacGeo, palletGeo, rackGeo } from './models'

type Side = 'front' | 'back' | 'left' | 'right'
interface Door {
  c: number
  w: number
  h: number
}

const WALL_T = 0.22
const RIB = 0.42

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.castShadow = shadow
  m.receiveShadow = true
  return m
}

/** Solid textured block resting on y. */
function block(g: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, pitch = RIB) {
  const m = mesh(tiledBox(w, h, d, pitch), mat, x, y + h / 2, z)
  g.add(m)
  return m
}

const ROT: Record<Side, number> = { front: 0, back: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 }

/**
 * A wall standing on the ground with door openings cut out of its base.
 * `a0..a1` run along world x (front/back) or world z (left/right); `at` is the
 * wall's fixed coordinate. `top` lists the roofline from a1 back to a0.
 */
function wall(g: THREE.Object3D, side: Side, a0: number, a1: number, at: number, top: [number, number][], doors: Door[], mat: THREE.Material, pitch = RIB) {
  const flip = side === 'back' || side === 'right'
  const lx = (a: number) => (flip ? -a : a)
  let x0 = lx(a0)
  let x1 = lx(a1)
  let outline = top.map(([a, y]) => [lx(a), y] as [number, number])
  if (flip) {
    ;[x0, x1] = [x1, x0]
    outline = outline.reverse()
  }
  const cuts = doors.map((d) => ({ ...d, c: lx(d.c) })).sort((p, q) => p.c - q.c)

  const s = new THREE.Shape()
  s.moveTo(x0, 0)
  for (const d of cuts) {
    s.lineTo(d.c - d.w / 2, 0)
    s.lineTo(d.c - d.w / 2, d.h)
    s.lineTo(d.c + d.w / 2, d.h)
    s.lineTo(d.c + d.w / 2, 0)
  }
  s.lineTo(x1, 0)
  for (const [x, y] of outline) s.lineTo(x, y)
  s.closePath()

  const geo = new THREE.ExtrudeGeometry(s, { depth: WALL_T, bevelEnabled: false })
  geo.translate(0, 0, -WALL_T)
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / pitch, uv.getY(i) / pitch)
  const m = mesh(geo, mat)
  m.rotation.y = ROT[side]
  if (side === 'front' || side === 'back') m.position.z = at
  else m.position.x = at
  g.add(m)
  return m
}

const flat = (a0: number, a1: number, h: number): [number, number][] => [
  [a1, h],
  [a0, h],
]
const gable = (a0: number, a1: number, h: number, rise: number): [number, number][] => [
  [a1, h],
  [(a0 + a1) / 2, h + rise],
  [a0, h],
]

/** Frame, interior pocket, bumpers, number tag and a pallet waiting in the doorway. */
function doorway(g: THREE.Object3D, side: 'front' | 'right', c: number, at: number, d: Door, frame: THREE.Material, tag?: string, pallet = true, lift = 0, shutter = false) {
  const M = mats()
  const k = new THREE.Group()
  const post = 0.24
  for (const sx of [-1, 1]) {
    k.add(mesh(new THREE.BoxGeometry(post, d.h + post, 0.34), frame, sx * (d.w / 2 + post / 2 - 0.02), (d.h + post) / 2, -0.05))
    k.add(mesh(new THREE.BoxGeometry(0.2, 0.42, 0.16), M.vcDark, sx * (d.w / 2 - 0.14), 0.4, 0.17))
  }
  k.add(mesh(new THREE.BoxGeometry(d.w + post * 2 - 0.04, post, 0.34), frame, 0, d.h + post / 2, -0.05))
  // pocket seen through the opening
  const pocket = mesh(new THREE.BoxGeometry(d.w, d.h, 2.4), M.interior, 0, d.h / 2 + 0.01, -1.2 - 0.01, false)
  k.add(pocket)
  k.add(mesh(new THREE.BoxGeometry(d.w, 0.05, 2.4), M.pocketFloor, 0, 0.025, -1.2, false))
  if (pallet) {
    const p = mesh(palletGeo('cardboard:0'), M.vc, 0.05, 0.02, -0.72)
    p.rotation.y = 0.05
    k.add(p)
  }
  if (shutter) {
    // roller door: the scene lowers and raises it with the bay's activity
    const s = mesh(tiledBox(d.w, d.h, 0.06, 0.3, 0.3), M.shutter, 0, d.h / 2, -0.09)
    k.add(s)
    ;((g.userData.shutters as THREE.Mesh[] | undefined) ?? (g.userData.shutters = [])).push(s)
  }
  if (tag) {
    const t = mesh(new THREE.PlaneGeometry(0.62, 0.46), decalMat(tagDecal(tag)), -d.w / 2 - 0.02, d.h + post + 0.36, 0.012, false)
    k.add(t)
  }
  k.position.y = lift
  if (side === 'front') k.position.set(c, lift, at)
  else {
    k.rotation.y = Math.PI / 2
    k.position.set(at, 0, c)
  }
  g.add(k)
}

/** Pitched roof centred on the origin with its ridge along x; returns a group to place. */
function gableRoof(len: number, depth: number, rise: number, mat: THREE.Material, over = 0.4) {
  const g = new THREE.Group()
  const half = depth / 2 + over
  const a = Math.atan2(rise, depth / 2)
  const slope = half / Math.cos(a)
  for (const s of [-1, 1]) {
    const m = mesh(tiledBox(len + over * 2, 0.14, slope, RIB), mat)
    m.rotation.x = s * a
    m.position.set(0, rise - (half / 2) * Math.tan(a) + 0.05, (s * half) / 2)
    g.add(m)
  }
  g.add(mesh(new THREE.BoxGeometry(len + over * 2 + 0.04, 0.12, 0.34), mats().blueDarkFlat, 0, rise + 0.09, 0))
  return g
}

function decal(g: THREE.Object3D, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0, transparent = false) {
  const m = mesh(new THREE.PlaneGeometry(w, h), decalMat(tex, transparent), x, y, z, false)
  m.rotation.set(rx, ry, 0, 'YXZ')
  g.add(m)
  return m
}

/** How many `width` wide stand `pitch` apart between two points along a wall, at most `most`. */
const fit = (from: number, to: number, pitch: number, most: number, width = 0) => Math.min(most, Math.max(0, Math.floor((to - from - width) / pitch) + 1))
/** Between the last two doors, where a building's sign hangs; over the door, where there is one. */
const signAt = (doors: readonly number[]) => (doors.length > 1 ? (doors[doors.length - 2] + doors[doors.length - 1]) / 2 : doors[0])

function hvacRow(g: THREE.Object3D, x: number, z: number, n: number, dx: number, y: number, ry = 0) {
  const M = mats()
  for (let i = 0; i < n; i++) {
    const m = mesh(hvacGeo(), M.vc, x + i * dx, y, z)
    m.rotation.y = ry
    g.add(m)
  }
}

/* ---------------------------------------------------------------- */
/*  Riverside Hub — compact blue depot                                */
/* ---------------------------------------------------------------- */
function depot(g: THREE.Group, id: SiteId) {
  const M = mats()
  const L = LAYOUTS[id]
  const dock: Door = { c: 0, w: 2.9, h: 3.3 }

  // main shed: ridge along x
  const [x0, x1, z0, z1, h, rise] = [17, 28.5, -11.5, -4, 4.3, 1.15]
  wall(g, 'front', x0, x1, z1, flat(x0, x1, h), L.doors.map((c) => ({ ...dock, c })), M.lightRib)
  wall(g, 'back', x0, x1, z0, flat(x0, x1, h), [], M.blueRib)
  wall(g, 'left', z0, z1, x0, gable(z0, z1, h, rise), [], M.blueRib)
  wall(g, 'right', z0, z1, x1, gable(z0, z1, h, rise), [{ c: -7.75, w: 3.3, h: 3.4 }], M.blueRibDark)
  const roof = gableRoof(x1 - x0, z1 - z0, rise, M.roofRib)
  roof.position.set((x0 + x1) / 2, h, (z0 + z1) / 2)
  g.add(roof)
  L.doors.forEach((c, i) => doorway(g, 'front', c, z1, dock, M.blue, `D${i + 1}`))
  doorway(g, 'right', -7.75, x1, { c: 0, w: 3.3, h: 3.4 }, M.blue, undefined, false)
  // blue trim on the pale front
  for (const x of [x0 + 0.14, x1 - 0.14]) g.add(mesh(new THREE.BoxGeometry(0.3, h, 0.3), M.blue, x, h / 2, z1 - 0.06))
  g.add(mesh(new THREE.BoxGeometry(x1 - x0, 0.34, 0.3), M.blue, (x0 + x1) / 2, h - 0.17, z1 - 0.06))
  // roof mark on the front slope
  const a = Math.atan2(rise, (z1 - z0) / 2)
  decal(g, roofDecal(id), 4.0, 2.5, (x0 + x1) / 2 + 0.2, h + rise * 0.5 + 0.17, (z0 + z1) / 2 + (z1 - z0) / 4 + 0.1, 0, -Math.PI / 2 + a, true)
  decal(g, signDecal(id, SITES[id].name), 1.7, 0.52, (L.doors[0] + L.doors[1]) / 2, 3.72, z1 + 0.02)
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.5, 0.5), M.white, x1 + 0.03, 3.5, -5.2))

  // tall shed behind: ridge along z, gable faces the yard
  const [tx0, tx1, tz0, tz1, th, trise] = [10.5, 17, -15, -3, 4.9, 1.0]
  wall(g, 'front', tx0, tx1, tz1, gable(tx0, tx1, th, trise), [{ ...dock, c: 13.75 }], M.blueRib)
  wall(g, 'back', tx0, tx1, tz0, gable(tx0, tx1, th, trise), [], M.blueRib)
  wall(g, 'left', tz0, tz1, tx0, flat(tz0, tz1, th), [], M.blueRib)
  wall(g, 'right', tz0, tz1, tx1, flat(tz0, tz1, th), [], M.blueRibDark)
  const troof = gableRoof(tz1 - tz0, tx1 - tx0, trise, M.roofRib)
  troof.rotation.y = Math.PI / 2
  troof.position.set((tx0 + tx1) / 2, th, (tz0 + tz1) / 2)
  g.add(troof)
  doorway(g, 'front', 13.75, tz1, dock, M.blue, 'D3')
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, th - 0.2, 10), M.white, tx0 + 0.2, th / 2, tz1 + 0.1))
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.2, 0.22), M.white, 13.75, 4.25, tz1 + 0.12))

  // low annex
  block(g, 4, 3.5, 6, M.blueRib, 8.5, 0, -7)
  g.add(mesh(new THREE.BoxGeometry(4.5, 0.16, 6.5), M.roofRib, 8.5, 3.58, -7))

  // yard furniture: rack, containers
  const rack = mesh(rackGeo(), M.vc, 21.4, 0, -17.2)
  g.add(rack)
}

/* ---------------------------------------------------------------- */
/*  Southfield Cross-Dock — saw-tooth roof                            */
/* ---------------------------------------------------------------- */
function sawtooth(g: THREE.Group, id: SiteId) {
  const M = mats()
  const L = LAYOUTS[id]
  const { x0, x1, zf } = L
  const z0 = zf - L.depth
  const [h, rise, teeth] = [5.4, 2.0, 5]
  const tw = (x1 - x0) / teeth
  const dock: Door = { c: 0, w: 3.0, h: 3.5 }

  const top: [number, number][] = []
  for (let k = teeth - 1; k >= 0; k--) top.push([x0 + (k + 1) * tw, h], [x0 + k * tw, h + rise])
  wall(g, 'front', x0, x1, zf, top, L.doors.map((c) => ({ ...dock, c })), M.lightRib)
  wall(g, 'back', x0, x1, z0, top, [], M.lightRib)
  wall(g, 'left', z0, zf, x0, flat(z0, zf, h + rise), [], M.lightRib)
  const sideDoors = L.sideDoors ?? []
  wall(g, 'right', z0, zf, x1, flat(z0, zf, h), sideDoors.map((c) => ({ ...dock, c })), M.lightRib)
  sideDoors.forEach((c, i) => doorway(g, 'right', c, x1, dock, M.blue, `D${L.doors.length + i + 1}`))
  const a = Math.atan2(rise, tw)
  for (let k = 0; k < teeth; k++) {
    const xa = x0 + k * tw
    const slab = mesh(tiledBox(tw / Math.cos(a) + 0.1, 0.14, L.depth + 0.8, RIB), M.roofRib)
    slab.rotation.z = -a
    slab.position.set(xa + tw / 2, h + rise / 2 + 0.07, (z0 + zf) / 2)
    g.add(slab)
    if (k > 0) g.add(mesh(new THREE.BoxGeometry(0.2, rise, L.depth), M.glazing, xa, h + rise / 2, (z0 + zf) / 2))
  }
  L.doors.forEach((c, i) => doorway(g, 'front', c, zf, dock, M.blue, `D${i + 1}`))
  for (const x of [x0 + 0.1, x1 - 0.1]) g.add(mesh(new THREE.BoxGeometry(0.36, x === x0 + 0.1 ? h + rise : h, 0.36), M.blue, x, (x === x0 + 0.1 ? h + rise : h) / 2, zf - 0.08))
  g.add(mesh(new THREE.BoxGeometry(0.36, h, 0.36), M.blue, x1 - 0.1, h / 2, z0 + 0.08))
  decal(g, signDecal(id, SITES[id].name), 2.3, 0.7, signAt(L.doors), 4.5, zf + 0.02)
}

/* ---------------------------------------------------------------- */
/*  Northgate DC — long panel shed with a glazed office               */
/* ---------------------------------------------------------------- */
function distribution(g: THREE.Group, id: SiteId) {
  const M = mats()
  const L = LAYOUTS[id]
  const { x0, x1, zf } = L
  const z0 = zf - L.depth
  const h = 6.4
  const dock: Door = { c: 0, w: 3.0, h: 3.5 }
  wall(g, 'front', x0, x1, zf, flat(x0, x1, h), L.doors.map((c) => ({ ...dock, c })), M.greyPanel, 1.4)
  wall(g, 'back', x0, x1, z0, flat(x0, x1, h), [], M.greyPanel, 1.4)
  wall(g, 'left', z0, zf, x0, flat(z0, zf, h), [], M.greyPanel, 1.4)
  wall(g, 'right', z0, zf, x1, flat(z0, zf, h), [], M.greyPanel, 1.4)
  g.add(mesh(new THREE.BoxGeometry(x1 - x0 - 0.5, 0.2, L.depth - 0.5), M.roofFlat, (x0 + x1) / 2, h - 0.35, (z0 + zf) / 2))
  // navy band wrapping the parapet
  const [bw, bd, by] = [x1 - x0 + 0.12, L.depth + 0.12, h - 0.33]
  for (let i = 0; i < fit(x0 + 6.5, x1, 9.6, 5, 4); i++) g.add(mesh(new THREE.BoxGeometry(7, 0.08, 1.5), M.skylight, x0 + 6.5 + i * 9.6, h - 0.22, z0 + 9.6, false))
  g.add(mesh(new THREE.BoxGeometry(bw, 0.62, 0.1), M.blueDarkFlat, (x0 + x1) / 2, by, zf + 0.02))
  g.add(mesh(new THREE.BoxGeometry(bw, 0.62, 0.1), M.blueDarkFlat, (x0 + x1) / 2, by, z0 - 0.02))
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.62, bd), M.blueDarkFlat, x1 + 0.02, by, (z0 + zf) / 2))
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.62, bd), M.blueDarkFlat, x0 - 0.02, by, (z0 + zf) / 2))
  L.doors.forEach((c, i) => doorway(g, 'front', c, zf, dock, M.blue, `D${i + 1}`))
  hvacRow(g, x0 + 7, z0 + 5, fit(x0 + 7, x1, 9.5, 5, 3), 9.5, h - 0.25)
  hvacRow(g, x0 + 11, z0 + 14, fit(x0 + 11, x1, 9.5, 5, 3), 9.5, h - 0.25)
  decal(g, signDecal(id, SITES[id].name), 2.6, 0.8, signAt(L.doors), 4.45, zf + 0.02)
  decal(g, roofDecal(id), 6, 3.75, (x0 + x1) / 2 + 8, h - 0.23, (z0 + zf) / 2 + 3.5, 0, -Math.PI / 2, true)

  // glazed office block on the left end
  const [ox0, ox1, oz0, oz1, oh] = [x0 - 9, x0, zf - 11, zf + 2.5, 5.8]
  const glass = mesh(tiledBox(ox1 - ox0, oh, oz1 - oz0, 1.5, 1.45), M.curtain, (ox0 + ox1) / 2, oh / 2, (oz0 + oz1) / 2)
  g.add(glass)
  g.add(mesh(new THREE.BoxGeometry(ox1 - ox0 + 0.5, 0.34, oz1 - oz0 + 0.5), M.blueDarkFlat, (ox0 + ox1) / 2, oh + 0.17, (oz0 + oz1) / 2))
  g.add(mesh(new THREE.BoxGeometry(ox1 - ox0 + 0.2, 0.3, oz1 - oz0 + 0.2), M.white, (ox0 + ox1) / 2, 0.15, (oz0 + oz1) / 2))
  g.add(mesh(new THREE.BoxGeometry(2.4, 0.14, 1.4), M.white, (ox0 + ox1) / 2, 2.7, oz1 + 0.7))
  hvacRow(g, (ox0 + ox1) / 2, (oz0 + oz1) / 2, 1, 0, oh + 0.3)
  decal(g, signDecal(id, SITES[id].name), 2.9, 0.89, ox0 - 0.03, 4.3, (oz0 + oz1) / 2 + 2.2, -Math.PI / 2)
}

/* ---------------------------------------------------------------- */
/*  Eastport Cold Chain — insulated white box, navy trim              */
/* ---------------------------------------------------------------- */
function coldStore(g: THREE.Group, id: SiteId) {
  const M = mats()
  const L = LAYOUTS[id]
  const { x0, x1, zf } = L
  const z0 = zf - L.depth
  const h = 7.2
  const dock: Door = { c: 0, w: 3.0, h: 3.5 }
  // Doors open at platform height, so the openings are cut that much taller.
  const deck = L.platform?.h ?? 0
  wall(g, 'front', x0, x1, zf, flat(x0, x1, h), L.doors.map((c) => ({ ...dock, c, h: dock.h + deck })), M.whitePanel, 1.2)
  wall(g, 'back', x0, x1, z0, flat(x0, x1, h), [], M.whitePanel, 1.2)
  wall(g, 'left', z0, zf, x0, flat(z0, zf, h), [], M.whitePanel, 1.2)
  wall(g, 'right', z0, zf, x1, flat(z0, zf, h), [], M.whitePanel, 1.2)
  g.add(mesh(new THREE.BoxGeometry(x1 - x0 - 0.5, 0.2, L.depth - 0.5), M.roofFlat, (x0 + x1) / 2, h - 0.3, (z0 + zf) / 2))
  // navy plinth, cap and corner posts
  const ring = (y: number, hh: number, out: number) => {
    g.add(mesh(new THREE.BoxGeometry(x1 - x0 + out * 2, hh, 0.1), M.navy, (x0 + x1) / 2, y, zf + out))
    g.add(mesh(new THREE.BoxGeometry(x1 - x0 + out * 2, hh, 0.1), M.navy, (x0 + x1) / 2, y, z0 - out))
    g.add(mesh(new THREE.BoxGeometry(0.1, hh, L.depth + out * 2), M.navy, x1 + out, y, (z0 + zf) / 2))
    g.add(mesh(new THREE.BoxGeometry(0.1, hh, L.depth + out * 2), M.navy, x0 - out, y, (z0 + zf) / 2))
  }
  ring(h - 0.14, 0.3, 0.03)
  for (const [x, z] of [[x0, zf], [x1, zf], [x1, z0], [x0, z0]]) g.add(mesh(new THREE.BoxGeometry(0.34, h, 0.34), M.navy, x, h / 2, z))
  for (let x = x0 + 12; x < x1 - 6; x += 12) g.add(mesh(new THREE.BoxGeometry(0.2, h, 0.12), M.navy, x, h / 2, zf + 0.03))
  L.doors.forEach((c, i) => doorway(g, 'front', c, zf, dock, M.navy, `D${i + 1}`, true, deck))
  hvacRow(g, x0 + 5, z0 + 6, fit(x0 + 5, x1, 6.2, 7, 3), 6.2, h - 0.2)
  hvacRow(g, x0 + 5, zf - 6, fit(x0 + 5, x1, 6.2, 7, 3), 6.2, h - 0.2)
  decal(g, roofDecal(id), 6, 3.75, (x0 + x1) / 2, h - 0.18, (z0 + zf) / 2, 0, -Math.PI / 2, true)
  decal(g, signDecal(id, SITES[id].name), 2.6, 0.8, x1 - 3.2, 4.6, zf + 0.02)

  // plant room and silos on the right
  const [ax0, ax1, az0, az1, ah] = [x1, x1 + 8.5, zf - 13, zf, 4.6]
  block(g, ax1 - ax0, ah, az1 - az0, M.whitePanel, (ax0 + ax1) / 2, 0, (az0 + az1) / 2, 1.2)
  g.add(mesh(new THREE.BoxGeometry(ax1 - ax0 + 0.1, 0.3, az1 - az0 + 0.1), M.navy, (ax0 + ax1) / 2, ah - 0.14, (az0 + az1) / 2))
  hvacRow(g, ax0 + 2.3, (az0 + az1) / 2 - 2.5, 2, 3.6, ah)
  hvacRow(g, ax0 + 2.3, (az0 + az1) / 2 + 2.5, 2, 3.6, ah)
  for (const [x, z, sh] of [[x1 + 2.6, z0 + 3.2, 7.4], [x1 + 6.3, z0 + 3.2, 7.4], [x1 + 4.4, z0 + 7.2, 6.2]]) {
    g.add(mesh(new THREE.CylinderGeometry(1.55, 1.55, sh, 28), M.white, x, sh / 2, z))
    const dome = mesh(new THREE.SphereGeometry(1.55, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.white, x, sh, z)
    dome.scale.y = 0.55
    g.add(dome)
    g.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.4, 28), M.navy, x, 0.2, z))
  }
  // Raised loading dock: trucks back up to its edge, forklifts and chargers live on top.
  const P = L.platform
  if (P) {
    const [pw, pz1, pc] = [P.x1 - P.x0, zf + P.depth, (P.x0 + P.x1) / 2]
    g.add(mesh(new THREE.BoxGeometry(pw, P.h, P.depth), M.deck, pc, P.h / 2, zf + P.depth / 2))
    // safety-yellow lip around the open edges
    const lip = 0.2
    g.add(mesh(new THREE.BoxGeometry(pw + lip, P.h + 0.012, lip), M.yellow, pc, (P.h + 0.012) / 2, pz1, false))
    for (const x of [P.x0, P.x1]) g.add(mesh(new THREE.BoxGeometry(lip, P.h + 0.012, P.depth), M.yellow, x, (P.h + 0.012) / 2, zf + P.depth / 2, false))
    // charging pad and a dock shelter behind every bay
    const cx = L.chargers.map((c) => c[0])
    g.add(mesh(new THREE.BoxGeometry(Math.max(...cx) - Math.min(...cx) + 2.4, 0.02, 4.6), M.pad, (Math.min(...cx) + Math.max(...cx)) / 2, P.h + 0.01, zf + 2.5, false))
    for (const bay of L.bays) {
      for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.22, 1.5, 0.5), M.vcDark, bay.x + sx * 1.42, P.h + 0.75, pz1 - 0.25))
      g.add(mesh(new THREE.BoxGeometry(3.06, 0.22, 0.5), M.vcDark, bay.x, P.h + 1.5 + 0.11, pz1 - 0.25))
      g.add(mesh(new THREE.BoxGeometry(2.6, 0.03, 1.5), M.yellow, bay.x, P.h + 0.015, pz1 - 0.95, false))
    }
    // ramp down to the yard at the right-hand end, with direction chevrons
    const [rl, rw] = [5.2, 3.6]
    const ramp = mesh(prism([[0, 0], [rl, 0], [0, P.h]], rw), M.deck, P.x1, 0, zf + 0.3 + rw / 2)
    g.add(ramp)
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) {
        const bar = mesh(new THREE.BoxGeometry(1.1, 0.02, 0.16), M.blue, P.x1 - 2.2 - i * 1.0, P.h + 0.012, zf + 0.3 + rw / 2 + s * 0.36, false)
        bar.rotation.y = s * 0.78
        g.add(bar)
      }
    }
  }
}

/* ---------------------------------------------------------------- */
/*  Westgate Robotics Hub — tall automated high-bay                   */
/* ---------------------------------------------------------------- */
function highBay(g: THREE.Group, id: SiteId) {
  const M = mats()
  const L = LAYOUTS[id]
  const { x0, x1, zf } = L
  const z0 = zf - L.depth
  const h = 10.5
  const dock: Door = { c: 0, w: 3.0, h: 3.5 }
  wall(g, 'front', x0, x1, zf, flat(x0, x1, h), L.doors.map((c) => ({ ...dock, c })), M.greyPanel, 1.5)
  wall(g, 'back', x0, x1, z0, flat(x0, x1, h), [], M.greyPanel, 1.5)
  wall(g, 'left', z0, zf, x0, flat(z0, zf, h), [], M.greyPanel, 1.5)
  wall(g, 'right', z0, zf, x1, flat(z0, zf, h), [], M.greyPanel, 1.5)
  g.add(mesh(new THREE.BoxGeometry(x1 - x0 - 0.5, 0.2, L.depth - 0.5), M.roofFlat, (x0 + x1) / 2, h - 0.3, (z0 + zf) / 2))
  const [bw, bd, by, bh] = [x1 - x0 + 0.14, L.depth + 0.14, h - 0.55, 1.1]
  g.add(mesh(new THREE.BoxGeometry(bw, bh, 0.1), M.blue, (x0 + x1) / 2, by, zf + 0.03))
  g.add(mesh(new THREE.BoxGeometry(bw, bh, 0.1), M.blue, (x0 + x1) / 2, by, z0 - 0.03))
  g.add(mesh(new THREE.BoxGeometry(0.1, bh, bd), M.blue, x1 + 0.03, by, (z0 + zf) / 2))
  g.add(mesh(new THREE.BoxGeometry(0.1, bh, bd), M.blue, x0 - 0.03, by, (z0 + zf) / 2))
  for (const [x, z] of [[x0, zf], [x1, zf], [x1, z0]]) g.add(mesh(new THREE.BoxGeometry(0.36, h, 0.36), M.blue, x, h / 2, z))
  L.doors.forEach((c, i) => doorway(g, 'front', c, zf, dock, M.blue, `D${i + 1}`, true, 0, true))
  hvacRow(g, x0 + 6, z0 + 5, 2, 3.4, h - 0.2)
  hvacRow(g, x1 - 9, z0 + 9, 2, 3.4, h - 0.2)
  decal(g, roofDecal(id), 7, 4.4, (x0 + x1) / 2, h - 0.18, (z0 + zf) / 2 + 2, 0, -Math.PI / 2, true)
  decal(g, signDecal(id, SITES[id].name), 3.4, 1.04, (x0 + x1) / 2, 6.4, zf + 0.02)

  // low office wing on the left
  const [ox0, ox1, oz0, oz1, oh] = [x0 - 9, x0, zf - 12, zf, 4.4]
  block(g, ox1 - ox0, oh, oz1 - oz0, M.whitePanel, (ox0 + ox1) / 2, 0, (oz0 + oz1) / 2, 1.5)
  const band = mesh(tiledBox(ox1 - ox0 + 0.06, 1.4, oz1 - oz0 + 0.06, 1.5, 1.4), M.curtain, (ox0 + ox1) / 2, 2.5, (oz0 + oz1) / 2, false)
  g.add(band)
  g.add(mesh(new THREE.BoxGeometry(ox1 - ox0 + 0.4, 0.26, oz1 - oz0 + 0.4), M.blue, (ox0 + ox1) / 2, oh + 0.13, (oz0 + oz1) / 2))
}

const BUILDERS = { depot, sawtooth, dc: distribution, cold: coldStore, highbay: highBay }

/**
 * Collapses a building into as few meshes as it has looks. A site is built
 * from a hundred or so boxes, panels and trims, each its own draw call (twice
 * over, with the shadow pass); everything that shares a material and shadow
 * flags is baked into one geometry instead. The parts that move — the roller
 * doors in `userData.shutters` — are left as they are.
 */
function mergeStatic(g: THREE.Group) {
  const moving = new Set<THREE.Object3D>((g.userData.shutters as THREE.Mesh[] | undefined) ?? [])
  const groups = new Map<string, THREE.Mesh[]>()
  g.updateMatrixWorld(true)
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || moving.has(o) || Array.isArray(o.material)) return
    // Only geometries with the same attributes can be joined.
    const shape = Object.keys(o.geometry.attributes).sort().join()
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${shape}`
    let list = groups.get(key)
    if (!list) groups.set(key, (list = []))
    list.push(o)
  })

  for (const list of groups.values()) {
    if (list.length < 2) continue
    const parts = list.map((m) => {
      const part = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
      return part.applyMatrix4(m.matrixWorld)
    })
    const merged = mergeGeometries(parts, false)
    for (const part of parts) part.dispose()
    if (!merged) continue
    const [first] = list
    const mesh = new THREE.Mesh(merged, first.material)
    mesh.castShadow = first.castShadow
    mesh.receiveShadow = first.receiveShadow
    mesh.renderOrder = first.renderOrder
    for (const m of list) m.removeFromParent()
    g.add(mesh)
  }
  // Groups emptied by the merge would still be walked every frame.
  for (const child of [...g.children]) if (child instanceof THREE.Group && !child.children.length) g.remove(child)
  return g
}

/** Static geometry for one site, in site-local coordinates. */
export function buildSite(id: SiteId) {
  const g = new THREE.Group()
  BUILDERS[SITES[id].style](g, id)
  return mergeStatic(g)
}
