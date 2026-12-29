import * as THREE from 'three'
import { Kit } from '../../../scene/kit'
import { mats } from '../../../scene/materials'
import { num, truthy } from '../../../twin/expression'
import { partsOf, type PartModel } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import { useStore } from '../../../store/useStore'
import { floorAt } from '../storeys'
import type { Twin } from '../twin'
import { statusOf } from '../words'
import { LAMPS, SHADES, glassMat, originOf, shadeOf } from './crowd'
import { DEFAULT_COLOR } from './shapes'

const RAD = Math.PI / 180
const LOOK_S = 0.2
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const flat = (points: readonly (readonly [number, number])[]) => points.map(([x, z]) => new THREE.Vector2(x, -z))

interface Kept {
  entity: Entity
  x: number
  y: number
  z: number
  heading: number
  /** How high it stands of its own height, and what it is going to; 0 while it is not drawn. */
  now: number
  want: number
  visible: boolean
  color: THREE.Color | null
}

/**
 * The parts of a type that have each thing's own outline: fields, blocks, roads. No two are alike, so they are no
 * instances of one body; all the same they are one draw call for each part. What a thing is by its place in the
 * type's list is what it is in here.
 */
export class Plans {
  readonly group = new THREE.Group()
  private readonly twin: Twin
  private readonly type: string
  private readonly parts: readonly PartModel[]
  private meshes: { part: PartModel; mesh: THREE.BatchedMesh; kept: Kept[] }[] = []
  /** The ids drawn, in order: another list is drawn anew. */
  private drawn: readonly string[] = []
  private roster = -1
  private since = LOOK_S
  private picked: string | null = null

  /** The parts of a type that are drawn so. */
  static of = (twin: Twin, type: string) => partsOf(twin.model.types[type]).filter((p) => p.shape === 'plan')

  constructor(twin: Twin, type: string) {
    this.twin = twin
    this.type = type
    this.parts = Plans.of(twin, type)
  }

  at(mesh: THREE.Object3D, batch: number | undefined): Entity | null {
    const found = this.meshes.find((m) => m.mesh === mesh)
    return (batch === undefined ? undefined : found?.kept[batch]?.entity) ?? null
  }

  /** Some things as they lie, for a picture: a figure's colour is the middle one of its scale. */
  static picture(twin: Twin, entities: readonly Entity[]): THREE.Mesh | null {
    const kit = new Kit()
    let any = false
    for (const e of entities) {
      for (const part of Plans.of(twin, e.type)) {
        if (part.picked || part.glass) continue
        any = true
        const { colors = SHADES } = part.shade ?? {}
        const [px, py, pz] = part.at ?? [0, 0, 0]
        kit.add(Plans.solidOf(twin, e, part, true), part.shade ? colors[Math.floor(colors.length / 2)] : part.status ? LAMPS.green : (part.color ?? DEFAULT_COLOR), [e.x + px, e.y + py, e.z + pz], [0, e.heading * RAD, 0])
      }
    }
    return any ? new THREE.Mesh(kit.build(), mats().vc) : null
  }

  private static solidOf(twin: Twin, entity: Entity, part: PartModel, bare = false): THREE.BufferGeometry {
    const { state } = twin
    const [w, h, d] = state.sizeOf(entity)
    const { outline, holes = [] } = state.outlineOf(entity) ?? {}
    const shape = new THREE.Shape(flat(outline ?? [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]))
    shape.holes.push(...holes.map((hole) => new THREE.Path(flat(hole))))
    // A type's part is as high as it says of a thing as high as the type; a taller one's is as much taller.
    const high = part.size[0] * (h / twin.model.types[entity.type].size[1])
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: high, bevelEnabled: false }).rotateX(-Math.PI / 2)
    if (bare) return geometry
    return new Kit().add(geometry, part.status || part.shade ? '#ffffff' : (part.color ?? DEFAULT_COLOR)).build()
  }

  private build(list: readonly Entity[]) {
    this.clear()
    this.drawn = list.map((e) => e.id)
    if (!list.length) return
    for (const part of this.parts) {
      const solids = list.map((e) => Plans.solidOf(this.twin, e, part))
      const mesh = new THREE.BatchedMesh(list.length, solids.reduce((n, g) => n + g.attributes.position.count, 0), 0, part.glass ? glassMat() : mats().vc)
      const kept = solids.map((g, i): Kept => {
        mesh.addInstance(mesh.addGeometry(g))
        g.dispose()
        return { entity: list[i], x: NaN, y: 0, z: 0, heading: 0, now: 1, want: 1, visible: true, color: null }
      })
      mesh.castShadow = mesh.receiveShadow = !part.glass
      // They stand side by side: sorting thousands of them each frame costs more than it saves.
      mesh.sortObjects = !!part.glass
      if (part.glass) mesh.renderOrder = 1
      this.meshes.push({ part, mesh, kept })
      this.group.add(mesh)
    }
  }

  update(dt: number) {
    const { twin } = this
    const list = twin.state.ofType(this.type)
    if (this.roster !== twin.state.roster) {
      this.roster = twin.state.roster
      if (list.length !== this.drawn.length || list.some((e, i) => e.id !== this.drawn[i])) this.build(list)
    }
    this.since += dt
    const { selection } = useStore.getState()
    const picked = selection?.kind === this.type ? selection.id : null
    const look = this.since >= LOOK_S || picked !== this.picked
    this.picked = picked
    if (look) this.since = 0
    const ease = 1 - Math.exp(-dt * 6)
    for (const { part, mesh, kept } of this.meshes) {
      const [px, py, pz] = part.at ?? [0, 0, 0]
      for (let i = 0; i < kept.length; i++) {
        const k = kept[i]
        // The state may have been put back to another moment, with things made anew.
        const e = (k.entity = list[i])
        const fresh = Number.isNaN(k.x)
        if (look || fresh) {
          const shown = (!part.picked || picked === e.id) && (part.when === undefined || truthy(twin.state.value(part.when, e)))
          k.want = !shown ? 0 : part.level === undefined ? 1 : Math.min(1, Math.max(0.002, num(twin.state.value(part.level, e))))
          if (fresh || !shown || !k.now) k.now = k.want
          const color = part.shade ? shadeOf(part.shade, twin.state.known(e) ? twin.state.value(part.shade.value, e) : null) : part.status ? LAMPS[statusOf(twin, e).tone] : null
          if (color && color !== k.color) mesh.setColorAt(i, (k.color = color))
        }
        const floor = floorAt(twin, e.place, e.floor)
        const [ox, oz] = originOf(twin, e.place)
        const y = floor === null ? NaN : floor + e.y
        const visible = !Number.isNaN(y) && (k.now > 0 || k.want > 0)
        // Said apart from where it stands: a part that comes or goes at once has not moved.
        if (visible !== k.visible) mesh.setVisibleAt(i, (k.visible = visible))
        const grown = k.want - k.now
        if (!fresh && grown === 0 && Object.is(k.y, y) && k.x === ox + e.x && k.z === oz + e.z && k.heading === e.heading) continue
        k.now = Math.abs(grown) < 1e-4 ? k.want : k.now + grown * ease
        Object.assign(k, { x: ox + e.x, y, z: oz + e.z, heading: e.heading })
        _q.setFromAxisAngle(_up, e.heading * RAD)
        _p.set(px, py, pz).applyQuaternion(_q)
        mesh.setMatrixAt(i, _m.compose(_p.set(k.x + _p.x, (y || 0) + _p.y, k.z + _p.z), _q, _s.set(1, Math.max(k.now, 1e-4), 1)))
      }
    }
  }

  private clear() {
    for (const { mesh } of this.meshes) {
      this.group.remove(mesh)
      mesh.dispose()
    }
    this.meshes = []
  }
  dispose() {
    this.clear()
  }
}
