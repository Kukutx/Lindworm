import * as THREE from 'three'
import { reducedMotion } from '../../../app/motion'
import { num } from '../../../twin/expression'
import type { FlowModel } from '../../../twin/model'
import { floorAt, groundUnder } from '../storeys'
import type { Twin } from '../twin'
import { originOf } from './crowd'
import { band, flatMat } from './ground'

/** Metres between two marks on a line at rest, and how fast they go at its fullest, in metres a second. */
const APART = 2.4
const FASTEST = 9
const LOOK_S = 0.25

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

interface Line {
  flow: FlowModel
  band: THREE.Mesh
  /** Metres along to each point. */
  at: number[]
  long: number
  first: number
  marks: number
  /** Share of its fullest it runs at, below 0 against its direction; and what that is easing towards. */
  now: number
  want: number
  gone: number
}

/**
 * What runs between things: each a band along its way, with marks on it that go the way it runs, faster the more
 * there is. All the marks are one draw call.
 */
export class Flows {
  readonly group = new THREE.Group()
  private readonly twin: Twin
  private readonly lines: Line[] = []
  private readonly marks: THREE.InstancedMesh | null = null
  private since = LOOK_S

  constructor(twin: Twin) {
    this.twin = twin
    let count = 0
    for (const flow of twin.model.flows ?? []) {
      const [ox, oz] = originOf(twin, flow.place ?? null)
      const y = 0.2 + (flow.y ?? 0)
      const geometry = band(flow.points, flow.width ?? 0.5, y)
      if (!geometry) continue
      const mesh = new THREE.Mesh(geometry, flatMat(flow.color ?? '#9fb2ee'))
      mesh.position.set(ox, 0, oz)
      mesh.receiveShadow = true
      this.group.add(mesh)
      const at = [0]
      for (let i = 1; i < flow.points.length; i++) at.push(at[i - 1] + Math.hypot(flow.points[i][0] - flow.points[i - 1][0], flow.points[i][1] - flow.points[i - 1][1]))
      const long = at[at.length - 1]
      const marks = Math.max(1, Math.floor(long / APART))
      this.lines.push({ flow, band: mesh, at, long, first: count, marks, now: 0, want: 0, gone: 0 })
      count += marks
    }
    if (!count) return
    const mesh = (this.marks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), count))
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    this.group.add(mesh)
  }

  update(dt: number) {
    const { marks, twin } = this
    if (!marks) return
    this.since += dt
    const look = this.since >= LOOK_S
    if (look) this.since = 0
    const still = reducedMotion()
    let changed = false
    for (const line of this.lines) {
      const { flow } = line
      if (look) line.want = Math.max(-1, Math.min(1, num(twin.value(flow.value, null, null)) / flow.max))
      const before = line.now
      line.now += (line.want - line.now) * (1 - Math.exp(-dt * 4))
      if (Math.abs(line.now) < 0.002 && Math.abs(line.want) < 0.002) line.now = 0
      const [ox, oz] = originOf(twin, flow.place ?? null)
      const storey = floorAt(twin, flow.place ?? null, flow.floor ?? null)
      const floor = storey === null ? null : storey + groundUnder(twin, flow.place ?? null, ox + flow.points[0][0], oz + flow.points[0][1])
      const turned = line.band.visible !== (floor !== null) || (floor !== null && line.band.position.y !== floor)
      line.band.visible = floor !== null
      if (floor !== null) line.band.position.y = floor
      if (line.now === 0 && before === 0 && !look && !turned) continue
      if (!still) line.gone += line.now * FASTEST * dt
      changed = true
      const apart = line.long / line.marks
      const share = Math.abs(line.now)
      const wide = (flow.width ?? 0.5) * 0.36
      for (let i = 0; i < line.marks; i++) {
        const s = (((i * apart + line.gone) % line.long) + line.long) % line.long
        let k = 1
        while (k < line.at.length - 1 && line.at[k] < s) k++
        const [a, b] = [flow.points[k - 1], flow.points[k]]
        const f = (s - line.at[k - 1]) / (line.at[k] - line.at[k - 1] || 1)
        _p.set(ox + a[0] + (b[0] - a[0]) * f, (floor ?? 0) + 0.24 + (flow.y ?? 0), oz + a[1] + (b[1] - a[1]) * f)
        _q.setFromAxisAngle(_up, Math.atan2(-(b[1] - a[1]), b[0] - a[0]))
        if (share < 0.002 || floor === null) _s.set(0, 0, 0)
        else _s.set(0.5 + share * 0.9, 1, wide)
        marks.setMatrixAt(line.first + i, _m.compose(_p, _q, _s))
      }
    }
    if (changed) marks.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose())
    if (this.marks) (this.marks.material as THREE.Material).dispose()
  }
}
