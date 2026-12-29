import * as THREE from 'three'

const _m = new THREE.Matrix4()
const _inverse = new THREE.Matrix4()
const _n = new THREE.Matrix3()
const _v = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _hit = new THREE.Vector3()
const _ray = new THREE.Ray()
/** Where something not drawn is: all of it in one point, which covers no pixel. */
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0)

interface Piece {
  /** Its first corner and how many it has. */
  start: number
  count: number
  box: THREE.Box3
  matrix: THREE.Matrix4
  visible: boolean
}

/** Notes that some corners were written: one stretch from the first to the last since the last upload. */
function wrote(attribute: THREE.BufferAttribute, start: number, count: number) {
  const [from, to] = [start * attribute.itemSize, (start + count) * attribute.itemSize]
  const range = attribute.updateRanges[0]
  if (range) {
    const end = Math.max(range.start + range.count, to)
    range.start = Math.min(range.start, from)
    range.count = end - range.start
  } else attribute.addUpdateRange(from, to - from)
  attribute.needsUpdate = true
}

/**
 * Many bodies of different forms as one mesh, each with a place and a colour of its own. They are moved here and not
 * by the graphics card, which suits what mostly stands still: every browser draws them in one call and a frame in
 * which nothing changes costs no script. (three's `BatchedMesh` needs `WEBGL_multi_draw` for that, which Firefox
 * does not have: there it is a call for each body.) A hit's `instanceId` is the body's index.
 */
export class OneMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  private readonly pieces: Piece[] = []
  private readonly corners: Float32Array
  private readonly facing: Float32Array

  /** `bodies` have a position, a normal and a colour in each corner and no index; they are taken over. */
  constructor(bodies: readonly THREE.BufferGeometry[], material: THREE.Material) {
    const total = bodies.reduce((n, g) => n + g.attributes.position.count, 0)
    const all = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), color: new Float32Array(total * 3) }
    const pieces: Piece[] = []
    let start = 0
    for (const body of bodies) {
      for (const name of ['position', 'normal', 'color'] as const) all[name].set(body.attributes[name].array as Float32Array, start * 3)
      const count = body.attributes.position.count
      pieces.push({ start, count, box: new THREE.Box3().setFromBufferAttribute(body.attributes.position as THREE.BufferAttribute), matrix: new THREE.Matrix4(), visible: true })
      start += count
      body.dispose()
    }
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color'] as const) geometry.setAttribute(name, new THREE.BufferAttribute(all[name].slice(), 3).setUsage(THREE.DynamicDrawUsage))
    super(geometry, material)
    this.pieces = pieces
    this.corners = all.position
    this.facing = all.normal
    // They stand all over the place, and working out how far is the work this saves.
    this.frustumCulled = false
  }

  place(i: number, matrix: THREE.Matrix4) {
    const piece = this.pieces[i]
    const turned = !sameTurn(piece.matrix, matrix)
    piece.matrix.copy(matrix)
    if (piece.visible) this.write(piece, matrix, turned)
    else if (turned) this.turn(piece, matrix)
  }

  show(i: number, visible: boolean) {
    const piece = this.pieces[i]
    if (piece.visible === visible) return
    piece.visible = visible
    this.write(piece, visible ? piece.matrix : NOWHERE, false)
  }

  isShown = (i: number) => this.pieces[i].visible

  paint(i: number, { r, g, b }: THREE.Color) {
    const { start, count } = this.pieces[i]
    const color = this.geometry.attributes.color as THREE.BufferAttribute
    for (let k = start; k < start + count; k++) color.setXYZ(k, r, g, b)
    wrote(color, start, count)
  }

  private write(piece: Piece, matrix: THREE.Matrix4, turned: boolean) {
    const { start, count } = piece
    const position = this.geometry.attributes.position as THREE.BufferAttribute
    for (let k = start; k < start + count; k++) {
      _v.fromArray(this.corners, k * 3).applyMatrix4(matrix)
      position.setXYZ(k, _v.x, _v.y, _v.z)
    }
    wrote(position, start, count)
    if (turned) this.turn(piece, matrix)
  }

  private turn({ start, count }: Piece, matrix: THREE.Matrix4) {
    const normal = this.geometry.attributes.normal as THREE.BufferAttribute
    _n.getNormalMatrix(matrix)
    for (let k = start; k < start + count; k++) {
      _v.fromArray(this.facing, k * 3).applyNormalMatrix(_n)
      normal.setXYZ(k, _v.x, _v.y, _v.z)
    }
    wrote(normal, start, count)
  }

  /** Asks each body's box first, so that thousands of them are looked through while the pointer moves. */
  override raycast(raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    this.pieces.forEach(({ start, count, box, matrix, visible }, instanceId) => {
      if (!visible) return
      _m.multiplyMatrices(this.matrixWorld, matrix)
      _ray.copy(raycaster.ray).applyMatrix4(_inverse.copy(_m).invert())
      if (!_ray.intersectsBox(box)) return
      let nearest: THREE.Intersection | null = null
      for (let k = start; k < start + count; k += 3) {
        const at = _ray.intersectTriangle(_a.fromArray(this.corners, k * 3), _b.fromArray(this.corners, k * 3 + 3), _c.fromArray(this.corners, k * 3 + 6), true, _hit)
        if (!at) continue
        const point = _hit.clone().applyMatrix4(_m)
        const distance = raycaster.ray.origin.distanceTo(point)
        if (distance < raycaster.near || distance > raycaster.far || (nearest && distance >= nearest.distance)) continue
        nearest = { distance, point, object: this, instanceId }
      }
      if (nearest) hits.push(nearest)
    })
  }

  dispose() {
    this.geometry.dispose()
  }
}

/** Whether two places differ in where they are and not in which way, or how much stretched, they stand. */
function sameTurn({ elements: a }: THREE.Matrix4, { elements: b }: THREE.Matrix4) {
  for (let k = 0; k < 11; k++) if (a[k] !== b[k]) return false
  return true
}
