import * as THREE from 'three'
import { reducedMotion } from '../../../app/motion'
import { mats } from '../../../scene/materials'
import { num, truthy, type Value } from '../../../twin/expression'
import type { ShadeModel, Tone } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import { useStore } from '../../../store/useStore'
import { floorAt, groundUnder } from '../storeys'
import type { Twin } from '../twin'
import { statusOf } from '../words'
import { AT_REST, bodyOf, stand, type Body, type Stance } from './shapes'

/** What a status looks like on a thing's lamp or trim: brighter than the chips, to be told apart in the scene. */
export const LAMPS: Record<Tone, THREE.Color> = {
  green: new THREE.Color('#2ecf7a'),
  blue: new THREE.Color('#4b97ff'),
  amber: new THREE.Color('#ffab2e'),
  red: new THREE.Color('#ef4b4b'),
  grey: new THREE.Color('#9aa5bd'),
}

let glass: THREE.MeshStandardMaterial | null = null
export const glassMat = () => (glass ??= new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.34, roughness: 0.2, depthWrite: false }))

const RAD = Math.PI / 180
/** Seconds between two looks at the formulas that move parts and colour lamps; in between, parts ease. */
const LOOK_S = 0.2
const _m = new THREE.Matrix4()
const _n = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _up = new THREE.Vector3(0, 1, 0)
const _s = new THREE.Vector3()
/** Wide enough to be met by any ray and any view: the instances move, and bounds worked out once would be wrong. */
const EVERYWHERE = new THREE.Sphere(new THREE.Vector3(), 1e6)

/** From light to dark of one blue: a figure on a scale, where the model names no colours. */
export const SHADES = ['#dbe6ff', '#8fb0fa', '#4a7bf0', '#1d46b8']
/** Colours a shade is worked out in: steps too small to be told apart, so that a figure that wavers paints nothing anew. */
const STEPS = 48
const ramps = new WeakMap<ShadeModel, THREE.Color[]>()
/** The colour of a figure by a shade; the lamps' grey for none. */
export function shadeOf(shade: ShadeModel, value: Value): THREE.Color {
  if (typeof value !== 'number') return LAMPS.grey
  let ramp = ramps.get(shade)
  if (!ramp) {
    const colors = (shade.colors ?? SHADES).map((c) => new THREE.Color(c))
    ramp = Array.from({ length: STEPS + 1 }, (_, i) => {
      const at = (i / STEPS) * (colors.length - 1)
      const k = Math.min(colors.length - 2, Math.floor(at))
      return colors[k].clone().lerp(colors[k + 1], at - k)
    })
    ramps.set(shade, ramp)
  }
  const share = (value - shade.from) / (shade.to - shade.from)
  return ramp[Math.round(Math.min(1, Math.max(0, share)) * STEPS)]
}

/** What is known of one instance, so that only what changed is written. */
interface Kept {
  id: string
  x: number
  y: number
  z: number
  heading: number
  /** Not drawn: on a storey that is not on screen. */
  away: boolean
  /** The colour of each piece that has one of its own. */
  dyes: (THREE.Color | null)[]
  /** One per moving part: as it stands, and what its formulas ask for. */
  parts: { now: Stance; want: Stance; rpm: number }[]
}

/**
 * Everything of one type, drawn with one draw call for each piece of its body however many there are. The body stands
 * where its thing does; a moving part is placed again whenever its formula's value changes, and one that turns, each
 * frame.
 */
export class Crowd {
  readonly group = new THREE.Group()
  readonly capacity: number
  private readonly twin: Twin
  private readonly type: string
  private readonly body: Body
  private readonly whole: THREE.InstancedMesh[] = []
  /** Pieces in the colour of the state, or of a figure. */
  private readonly tinted: { mesh: THREE.InstancedMesh; shade: ShadeModel | undefined }[] = []
  private readonly moving: THREE.InstancedMesh[] = []
  private kept: Kept[] = []
  private since = LOOK_S
  private picked: string | null = null

  constructor(twin: Twin, type: string, capacity: number) {
    this.twin = twin
    this.type = type
    this.capacity = capacity
    this.body = bodyOf(twin.model.types[type])
    const add = (geometry: THREE.BufferGeometry, clear = false) => {
      const mesh = new THREE.InstancedMesh(geometry, clear ? glassMat() : mats().vc, capacity)
      mesh.count = 0
      mesh.castShadow = !clear
      mesh.receiveShadow = !clear
      mesh.boundingSphere = EVERYWHERE
      mesh.frustumCulled = false
      this.group.add(mesh)
      return mesh
    }
    if (this.body.still) this.whole.push(add(this.body.still))
    if (this.body.status) {
      const mesh = add(this.body.status)
      this.whole.push(mesh)
      this.tinted.push({ mesh, shade: undefined })
    }
    for (const { part, geometry } of this.body.moving) {
      const mesh = add(geometry, part.glass)
      this.moving.push(mesh)
      if (part.status || part.shade) this.tinted.push({ mesh, shade: part.shade })
    }
    // Last, over what stands inside it.
    if (this.body.glass) {
      const mesh = add(this.body.glass, true)
      mesh.renderOrder = 1
      this.whole.push(mesh)
    }
  }

  private get list(): readonly Entity[] {
    return this.twin.state.ofType(this.type)
  }
  /** What the instance under a pointer is. */
  at(instance: number | undefined): Entity | null {
    return instance === undefined ? null : (this.list[instance] ?? null)
  }

  update(dt: number) {
    const { list, twin } = this
    const n = Math.min(list.length, this.capacity)
    this.since += dt
    // What is drawn only of the one picked is seen at once.
    const { selection } = useStore.getState()
    const picked = selection?.kind === this.type ? selection.id : null
    const look = this.since >= LOOK_S || picked !== this.picked
    this.picked = picked
    if (look) this.since = 0
    const touched = new Set<THREE.InstancedMesh>()
    const dyed = new Set<THREE.InstancedMesh>()
    const still = reducedMotion()
    for (let i = 0; i < n; i++) {
      const entity = list[i]
      let kept = this.kept[i]
      const fresh = !kept || kept.id !== entity.id
      if (fresh) kept = this.kept[i] = { id: entity.id, x: NaN, y: 0, z: 0, heading: 0, away: false, dyes: this.tinted.map(() => null), parts: this.body.moving.map(() => ({ now: { ...AT_REST }, want: { ...AT_REST }, rpm: 0 })) }
      if (look || fresh) this.ask(entity, kept, fresh)

      const [ox, oz] = originOf(twin, entity.place)
      const floor = floorAt(twin, entity.place, entity.floor)
      const away = floor === null
      const [x, y, z] = [ox + entity.x, (floor ?? 0) + groundUnder(twin, entity.place, ox + entity.x, oz + entity.z) + entity.y, oz + entity.z]
      const moved = kept.away !== away || kept.x !== x || kept.z !== z || kept.y !== y || kept.heading !== entity.heading
      let posed = false
      const pose = () => {
        if (posed) return
        posed = true
        _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, entity.heading * RAD), away ? _s.set(0, 0, 0) : this.scaleOf(entity))
      }
      if (moved) {
        pose()
        kept.away = away
        kept.x = x
        kept.y = y
        kept.z = z
        kept.heading = entity.heading
        for (const mesh of this.whole) {
          mesh.setMatrixAt(i, _m)
          touched.add(mesh)
        }
      }
      for (let k = 0; k < this.moving.length; k++) {
        const { now, want, rpm } = kept.parts[k]
        const changed = ease(now, want, dt)
        if (rpm && !still && now.shown) now.spun = (now.spun + (rpm / 60) * Math.PI * 2 * dt) % (Math.PI * 2)
        else if (!changed && !moved) continue
        pose()
        this.moving[k].setMatrixAt(i, _n.multiplyMatrices(_m, stand(this.body.moving[k].part, now, _n)))
        touched.add(this.moving[k])
      }
      if (this.tinted.length && (look || fresh)) {
        const lamp = LAMPS[statusOf(twin, entity).tone]
        this.tinted.forEach(({ mesh, shade }, k) => {
          const color = shade ? shadeOf(shade, twin.state.known(entity) ? twin.state.value(shade.value, entity) : null) : lamp
          if (color === kept.dyes[k]) return
          kept.dyes[k] = color
          mesh.setColorAt(i, color)
          dyed.add(mesh)
        })
      }
    }
    for (const mesh of [...this.whole, ...this.moving]) mesh.count = n
    this.kept.length = n
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true
    for (const mesh of dyed) mesh.instanceColor!.needsUpdate = true
  }

  /** How far its body is stretched, where it has a size of its own. */
  private scaleOf(entity: Entity) {
    const { size } = entity
    // What stands in an outline of its own keeps its measures: a sign in a field.
    if (!size || this.twin.state.outlineOf(entity)) return _s.set(1, 1, 1)
    const own = this.twin.model.types[this.type].size
    return _s.set(size[0] / own[0], size[1] / own[1], size[2] / own[2])
  }

  /** What the formulas of the moving parts say now. */
  private ask(entity: Entity, kept: Kept, fresh: boolean) {
    this.body.moving.forEach(({ part }, k) => {
      const { now, want } = kept.parts[k]
      const value = (formula: string) => num(this.twin.state.value(formula, entity))
      if (part.when !== undefined || part.picked) want.shown = (!part.picked || this.picked === entity.id) && (part.when === undefined || truthy(this.twin.state.value(part.when, entity)))
      if (part.level !== undefined) want.level = Math.min(1, Math.max(0, value(part.level)))
      if (part.slide) want.slide = value(part.slide.to)
      if (part.lean) want.lean = value(part.lean.degrees)
      if (part.spin) kept.parts[k].rpm = value(part.spin.rpm)
      if (fresh) Object.assign(now, want)
    })
  }

  dispose() {
    for (const mesh of [...this.whole, ...this.moving]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }
}

/** Brings a part towards how it should stand; says whether that moved it. */
function ease(now: Stance, want: Stance, dt: number) {
  let changed = now.shown !== want.shown
  now.shown = want.shown
  const k = 1 - Math.exp(-dt * 6)
  for (const key of ['level', 'slide', 'lean'] as const) {
    const by = want[key] - now[key]
    if (by === 0) continue
    now[key] = Math.abs(by) < 1e-4 ? want[key] : now[key] + by * k
    changed = true
  }
  return changed
}

const NOWHERE = [0, 0] as const
/** World position of the middle of a place's floor. */
export function originOf(twin: Twin, place: string | null): readonly [number, number] {
  return (place === null ? undefined : twin.origins.get(place)) ?? NOWHERE
}
