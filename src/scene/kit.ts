import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type V3 = [number, number, number]

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _c = new THREE.Color()

/**
 * Tiny constructive kit: collects coloured primitives and bakes them into one
 * vertex-coloured BufferGeometry, so a whole truck or forklift is one draw call.
 */
export class Kit {
  private parts: THREE.BufferGeometry[] = []

  /** evel sets how finely rounded edges are tessellated: 1 for small props, 2 for hero models. */
  private bevel: number
  constructor(bevel = 2) {
    this.bevel = bevel
  }

  /** `color` null: it has a colour in each of its corners already. */
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | null, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && !(name === 'color' && color === null)) g.deleteAttribute(name)
    }
    _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scale))
    g.applyMatrix4(_m)
    if (color !== null) {
      _c.set(color)
      const n = g.attributes.position.count
      const colors = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        colors[i * 3] = _c.r
        colors[i * 3 + 1] = _c.g
        colors[i * 3 + 2] = _c.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    this.parts.push(g)
    if (geo !== g && !geo.userData.keep) geo.dispose()
    return this
  }

  /** Box centred at (x, y, z). `r` > 0 gives softly bevelled edges. */
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, r = 0, rot: V3 = [0, 0, 0]) {
    const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, this.bevel, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d)
    return this.add(geo, color, [x, y, z], rot)
  }

  cyl(rTop: number, rBottom: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rot: V3 = [0, 0, 0], seg = 20) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, [x, y, z], rot)
  }

  sphere(r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, scale: V3 = [1, 1, 1], detail = 2) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, [x, y, z], [0, 0, 0], scale)
  }

  build() {
    const geo = mergeGeometries(this.parts, false)!
    for (const p of this.parts) p.dispose()
    this.parts = []
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    return geo
  }
}

/** Scales a BoxGeometry's UVs so a repeating texture keeps its real-world pitch. */
export function tiledBox(w: number, h: number, d: number, pitch: number, pitchV = pitch) {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv as THREE.BufferAttribute
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 vertices each)
  const spans: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i
      uv.setXY(k, (uv.getX(k) * spans[f][0]) / pitch, (uv.getY(k) * spans[f][1]) / pitchV)
    }
  }
  return g
}

/** Extruded prism from a 2D outline in the XY plane, depth along Z, centred on Z. */
export function prism(points: [number, number][], depth: number) {
  const shape = new THREE.Shape()
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  g.translate(0, 0, -depth / 2)
  return g
}
