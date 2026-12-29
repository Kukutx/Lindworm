import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Kit } from '../../../scene/kit'
import { partsOf, type PartModel, type TypeModel } from '../../../twin/model'
import { meshOf } from './meshes'

/** The parts of a model's things as geometry: what never moves of a type baked into one, what moves on its own. */

const RAD = Math.PI / 180
export const DEFAULT_COLOR = '#dfe4f0'

/** A floor plan, [x, z], as a shape that stands up into it. */
const plan = (points: readonly (readonly [number, number])[]) => points.map(([x, z]) => new THREE.Vector2(x, -z))

/** One solid with its foot's middle at the origin; a prism, where its outline says. */
function solid({ shape = 'box', size, round = 0, outline = [], holes = [], file }: PartModel): THREE.BufferGeometry {
  const [a, b = a, c = a] = size
  switch (shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(a / 2, (size.length > 2 ? c : a) / 2, b, 24).translate(0, b / 2, 0)
    case 'cone':
      return new THREE.CylinderGeometry(size.length > 2 ? a / 2 : 0, (size.length > 2 ? c : a) / 2, b, 24).translate(0, b / 2, 0)
    case 'prism': {
      const floor = new THREE.Shape(plan(outline))
      floor.holes.push(...holes.map((hole) => new THREE.Path(plan(hole))))
      return new THREE.ExtrudeGeometry(floor, { depth: a, bevelEnabled: false }).rotateX(-Math.PI / 2)
    }
    case 'mesh': {
      const mesh = meshOf(file)
      if (!mesh) break
      const { max, min } = mesh.boundingBox!
      const fit = Math.min(...[a / (max.x - min.x), b / (max.y - min.y), c / (max.z - min.z)].filter(Number.isFinite))
      return mesh.clone().scale(fit, fit, fit)
    }
    case 'sphere':
      return new THREE.IcosahedronGeometry(a / 2, 3).translate(0, a / 2, 0)
  }
  return (round > 0 ? new RoundedBoxGeometry(a, b, c, 2, Math.min(round, a / 2, b / 2, c / 2)) : new THREE.BoxGeometry(a, b, c)).translate(0, b / 2, 0)
}

/** Where a part's copies stand from its own point. */
function copies({ repeat }: PartModel): [number, number, number][] {
  if (!repeat) return [[0, 0, 0]]
  const { count, step } = repeat
  const out: [number, number, number][] = []
  for (let i = 0; i < Math.max(1, count[0]); i++) for (let j = 0; j < Math.max(1, count[1]); j++) for (let k = 0; k < Math.max(1, count[2]); k++) out.push([i * step[0], j * step[1], k * step[2]])
  return out
}

/** Parts baked into one geometry. `white`: left for the colour of whatever draws it. */
export function bake(parts: readonly PartModel[], white = false): THREE.BufferGeometry | null {
  if (!parts.length) return null
  const kit = new Kit()
  for (const part of parts) {
    const [x, y, z] = part.at ?? [0, 0, 0]
    const [rx, ry, rz] = part.turn ?? [0, 0, 0]
    // A body from a file has colours of its own, unless the part says one.
    const color = white ? '#ffffff' : (part.color ?? (part.shape === 'mesh' && meshOf(part.file) ? null : DEFAULT_COLOR))
    for (const [dx, dy, dz] of copies(part)) kit.add(solid(part), color, [x + dx, y + dy, z + dz], [rx * RAD, ry * RAD, rz * RAD])
  }
  return kit.build()
}

/** Whether a part has to be placed anew as things change. */
export const moves = (p: PartModel) => !!(p.spin || p.level !== undefined || p.slide || p.lean || p.when !== undefined || p.shade || p.picked)

/** A type's body in the pieces it is drawn in. */
export interface Body {
  still: THREE.BufferGeometry | null
  status: THREE.BufferGeometry | null
  glass: THREE.BufferGeometry | null
  moving: { part: PartModel; geometry: THREE.BufferGeometry }[]
}

export function bodyOf(type: Pick<TypeModel, 'parts' | 'size'>): Body {
  // What has each thing's own outline is drawn apart from what they share (plans.ts).
  const parts = partsOf(type).filter((p) => p.shape !== 'plan')
  const fixed = parts.filter((p) => !moves(p))
  return {
    still: bake(fixed.filter((p) => !p.status && !p.glass)),
    status: bake(fixed.filter((p) => p.status && !p.glass), true),
    glass: bake(fixed.filter((p) => p.glass)),
    // Around its own point: what places it adds that.
    moving: parts.filter(moves).map((part) => ({ part, geometry: bake([{ ...part, at: [0, 0, 0], turn: [0, 0, 0] }], part.status || !!part.shade)! })),
  }
}

/** How a moving part stands at the moment. */
export interface Stance {
  shown: boolean
  level: number
  slide: number
  /** Degrees. */
  lean: number
  /** Radians turned so far. */
  spun: number
}
export const AT_REST: Stance = { shown: true, level: 1, slide: 0, lean: 0, spun: 0 }

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _r = new THREE.Quaternion()
const _e = new THREE.Euler()
const _s = new THREE.Vector3()

/** A moving part's place within its thing. */
export function stand(part: PartModel, at: Stance, out: THREE.Matrix4) {
  const [x, y, z] = part.at ?? [0, 0, 0]
  const [bx, by, bz] = part.slide?.by ?? [0, 0, 0]
  _p.set(x + bx * at.slide, y + by * at.slide, z + bz * at.slide)
  const [rx, ry, rz] = part.turn ?? [0, 0, 0]
  _q.setFromEuler(_e.set(rx * RAD, ry * RAD, rz * RAD))
  if (part.lean) _q.multiply(_r.setFromAxisAngle(AXES[part.lean.axis ?? 'x'], at.lean * RAD))
  if (part.spin) _q.multiply(_r.setFromAxisAngle(AXES[part.spin.axis ?? 'y'], at.spun))
  if (at.shown) _s.set(1, Math.max(1e-4, at.level), 1)
  else _s.set(0, 0, 0)
  return out.compose(_p, _q, _s)
}
