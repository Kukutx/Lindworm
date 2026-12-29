import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FONT, mats, memo, paint } from '../../../scene/materials'
import type { FloorModel, PartModel, PlaceModel, TwinModel, ZoneModel } from '../../../twin/model'
import { networkOf } from '../frame'
import { bake } from './shapes'

/** What stands still under a model's things: its places' floors and buildings, the zones and routes painted on them. */

/** Heights of what lies on the ground, each clear of the one below it at any zoom. */
const LAYER = { slab: 0.12, zone: 0.14, line: 0.16, words: 0.18 }

function roundedRect(w: number, d: number, r: number) {
  const s = new THREE.Shape()
  const [x, y] = [-w / 2, -d / 2]
  const c = Math.min(r, w / 2, d / 2)
  s.moveTo(x + c, y)
  s.lineTo(x + w - c, y)
  s.quadraticCurveTo(x + w, y, x + w, y + c)
  s.lineTo(x + w, y + d - c)
  s.quadraticCurveTo(x + w, y + d, x + w - c, y + d)
  s.lineTo(x + c, y + d)
  s.quadraticCurveTo(x, y + d, x, y + d - c)
  s.lineTo(x, y + c)
  s.quadraticCurveTo(x, y, x + c, y)
  return s
}
const flat = (w: number, d: number, r: number) => new THREE.ShapeGeometry(roundedRect(w, d, r), 6).rotateX(-Math.PI / 2)

/** The kerb round a place's floor and the floor itself. */
function slab({ size: [w, d] }: PlaceModel) {
  const kerb = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(w + 2.4, d + 2.4, 3.4), { depth: LAYER.slab - 0.02, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2), mats().sidewalk)
  const floor = new THREE.Mesh(flat(w, d, 2.4), mats().yard)
  floor.position.y = LAYER.slab
  kerb.receiveShadow = floor.receiveShadow = true
  return [kerb, floor]
}

const colored = new Map<string, THREE.MeshStandardMaterial>()
export function flatMat(color: string, opacity = 1) {
  const key = `${color}@${opacity}`
  let m = colored.get(key)
  if (!m) colored.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })))
  return m
}

/** A band along a line of points, its corners filled. */
export function band(points: readonly (readonly [number, number])[], width: number, y: number, closed = false) {
  const line = closed ? [...points, points[0]] : points
  const parts: THREE.BufferGeometry[] = []
  for (let i = 1; i < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i - 1], line[i]]
    const long = Math.hypot(bx - ax, bz - az)
    if (!long) continue
    parts.push(new THREE.PlaneGeometry(long, width).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(bz - az), bx - ax)).translate((ax + bx) / 2, y, (az + bz) / 2))
  }
  for (const [x, z] of closed ? points : points.slice(1, -1)) parts.push(new THREE.CircleGeometry(width / 2, 12).rotateX(-Math.PI / 2).translate(x, y, z))
  const out = parts.length ? mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))) : null
  parts.forEach((g) => g.dispose())
  return out
}

/** Words painted on the floor along its near side, `high` metres tall. */
function words(text: string, high: number, x: number, z: number, wide: number) {
  const [W, H] = [1024, 128]
  const texture = memo(`floor:${text}`, () =>
    paint(W, H, (g) => {
      g.fillStyle = 'rgba(52, 66, 118, 0.62)'
      g.font = `700 84px ${FONT}`
      g.textBaseline = 'middle'
      g.fillText(text, 6, H / 2, W - 12)
    }),
  )
  const long = Math.min(wide, (high * W) / H)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(long, (long * H) / W).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 1, depthWrite: false }))
  mesh.position.set(x + long / 2, LAYER.words, z)
  return mesh
}

/** One place: its floor, zones and names, and its buildings. Its own origin is the group's. */
export function buildPlace(place: PlaceModel, name = (text: string) => text): THREE.Group {
  const root = new THREE.Group()
  root.position.set(place.origin[0], 0, place.origin[1])
  // Apart from its storeys, so that one of them can be shown by itself.
  const whole = new THREE.Group()
  whole.name = WHOLE
  if (!place.bare) whole.add(...slab(place))
  furnish(whole, place, Math.max(...place.size), name)
  root.add(whole)
  for (const floor of place.floors ?? []) root.add(buildFloor(place, floor, name))
  return root
}
/** What a place's group calls the part of it that is no storey. */
export const WHOLE = ' whole'

/** The slab of a storey: thick enough to be seen from the side, its top where the ground's is. */
const SLAB = 0.35
function buildFloor(place: PlaceModel, floor: FloorModel, name: (text: string) => string) {
  const root = new THREE.Group()
  root.name = floor.id
  const [w, d] = floor.size ?? place.size
  const [x, z] = floor.at ?? [0, 0]
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(w, d, 0.4), { depth: SLAB, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2), mats().yard)
  mesh.position.set(x, LAYER.slab - SLAB, z)
  mesh.castShadow = mesh.receiveShadow = true
  root.add(mesh)
  furnish(root, floor, Math.max(w, d), name)
  return root
}

/** Marked floor and what is built on it. */
function furnish(root: THREE.Group, { zones, structures = [] }: { zones?: ZoneModel[]; structures?: PartModel[] }, wide: number, name: (text: string) => string) {
  for (const zone of zones ?? []) {
    const [w, d] = zone.size
    const color = zone.color ?? '#c9d5f7'
    const mesh = new THREE.Mesh(flat(w, d, 0.8), flatMat(color, 0.55))
    mesh.position.set(zone.at[0], LAYER.zone, zone.at[1])
    mesh.receiveShadow = true
    root.add(mesh)
    // Large enough to be read with the whole place in view.
    const high = Math.min(Math.max(1.5, wide / 60), d * 0.16)
    if (zone.label) root.add(words(name(zone.label), high, zone.at[0] - w / 2 + 0.6, zone.at[1] + d / 2 - Math.min(high * 0.75, d * 0.12), w - 1.2))
  }
  for (const [geometry, clear] of [[bake(structures.filter((s) => !s.glass)), false], [bake(structures.filter((s) => s.glass)), true]] as const) {
    if (!geometry) continue
    const mesh = new THREE.Mesh(geometry, clear ? flatGlass() : mats().vc)
    mesh.castShadow = !clear
    mesh.receiveShadow = !clear
    mesh.name = 'structures'
    if (clear) mesh.renderOrder = 1
    root.add(mesh)
  }
}
let seeThrough: THREE.MeshStandardMaterial | null = null
const flatGlass = () => (seeThrough ??= new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.26, roughness: 0.2, depthWrite: false }))

/** The open ground all of it stands on. */
export function openGround(model: TwinModel) {
  const { box } = networkOf(model)
  // As far as the eye reaches from a view of all of it.
  const size = Math.max(6000, Math.hypot(box.w, box.d) * 12)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mats().ground)
  mesh.position.set(box.x + box.w / 2, -0.02, box.z + box.d / 2)
  mesh.receiveShadow = true
  return mesh
}

/** The routes that have a colour, painted along the floor. */
export function paintRoutes(model: TwinModel): THREE.Group {
  const root = new THREE.Group()
  for (const route of Object.values(model.routes ?? {})) {
    const geometry = route.color ? band(route.points, route.width ?? 0.28, LAYER.line, route.loop) : null
    if (!geometry) continue
    const mesh = new THREE.Mesh(geometry, flatMat(route.color!))
    const [x, z] = model.places.find((p) => p.id === route.place)?.origin ?? [0, 0]
    mesh.position.set(x, 0, z)
    mesh.receiveShadow = true
    mesh.userData = { place: route.place ?? null, floor: route.floor ?? null }
    root.add(mesh)
  }
  return root
}
