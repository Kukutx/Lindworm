import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { PRODUCTS } from '../../data/catalog'
import { t } from '../../../../i18n'
import { bayName, dockStatus, dockTruck, fmtInt, forkliftStatus, labelOf, productName, truckStatus, type Tone } from '../../sim/view'
import { world } from '../../sim/world'
import { framePlaced, useStore, useTick } from '../../../../store/useStore'
import type { Dock, EntityRef, Forklift as ForkliftData, PalletLook, ProductKey, SiteId, Truck } from '../../types'
import { INDOOR, cam } from '../../../../scene/camera'
import { atDoor, pickedSize, placePicked, showsThrough } from './picked'
import { indoorSpots, spotKey, type Spot } from '../../../../scene/spots'
import { picksBy } from '../../../../scene/tap'
import { pointCursor } from '../../../../scene/interaction'
import { Kit } from '../../../../scene/kit'
import { Marker } from '../../../../scene/Marker'
import { SceneHtml } from '../../../../scene/SceneHtml'
import { C, decalMat, mats, tagDecal } from '../../../../scene/materials'
import { trailerDecal } from '../decals'
import { BOX, FORK_REACH, FORK_TRAVEL, forkliftBodyGeo, forkliftForksGeo, palletGeo, trailerDecalGeo, truckGeo } from '../models'
import { DOOR, RACK, REVERSE, SERVICE, STAGING, WALL, planInterior, rackHeight, stockZones, zoneAt, zoneFill, type Door, type InteriorPlan } from './plan'

const WALL_COLOR = '#dde2ee'
const LOAD_COLOR: Record<PalletLook, string> = { cardboard: C.tan, blue: '#3f6cf0', white: '#f1f2f6' }
// A bay's lamp indoors takes the tone of its status, as the lamp over the same door outside does.
const LIGHT: Record<Tone, string> = { green: '#22c55e', blue: '#3b82f6', amber: '#f59e0b', red: '#ef4444', grey: '#9aa2b6' }
const REAR = BOX.z - BOX.d / 2

/* ---------------------------------------------------------------- */
/*  Hover label                                                       */
/* ---------------------------------------------------------------- */
interface Label {
  x: number
  y: number
  z: number
  title: string
  sub: string
  /** The title is a name, perhaps long (a product's), not a short code: it gives way in the pill, the rest stays whole. */
  named?: boolean
  /** What it names, when that can be picked: its pill gives way to the pick's own. */
  key?: string
}
type SetLabel = (label: Label | null) => void

/** Pointer handlers for something indoors that can be pointed at, and selected as what `picks` says it is. */
function pointable(setLabel: SetLabel, label: () => Label | null, picks: () => EntityRef | null) {
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      if (cam.dragging) return
      setLabel(label())
      pointCursor(true)
    },
    onPointerOut: () => {
      setLabel(null)
      pointCursor(false)
    },
    onClick: picksBy((e: ThreeEvent<MouseEvent>) => {
      const ref = e.delta > 5 ? null : picks()
      if (!ref) return
      e.stopPropagation()
      useStore.getState().select(ref)
    }, picks),
  }
}

/* ---------------------------------------------------------------- */
/*  The building: floor markings, walls, door portals, rack steel     */
/* ---------------------------------------------------------------- */
function buildShell(plan: InteriorPlan) {
  const { width: W, depth: D, levels } = plan.spec
  const k = new Kit(1)
  const line = (w: number, d: number, x: number, z: number, color: string = C.yellow) => k.box(w, 0.012, d, color, x, 0.016, z)

  // Perimeter walls, cut down to waist height so the floor can be seen, with a gap at every door.
  const run = (from: number, to: number, fixed: number, alongX: boolean) => {
    if (to - from < 0.05) return
    const [w, d] = alongX ? [to - from, WALL.t] : [WALL.t, to - from]
    const [x, z] = alongX ? [(from + to) / 2, fixed] : [fixed, (from + to) / 2]
    k.box(w, WALL.h, d, WALL_COLOR, x, WALL.h / 2, z)
    k.box(w + 0.04, WALL.cap, d + 0.04, C.blue, x, WALL.h + WALL.cap / 2, z)
  }
  const wall = (from: number, to: number, fixed: number, alongX: boolean, gaps: number[]) => {
    let at = from
    for (const g of [...gaps].sort((a, b) => a - b)) {
      run(at, g - DOOR.width / 2 - 0.2, fixed, alongX)
      at = g + DOOR.width / 2 + 0.2
    }
    run(at, to, fixed, alongX)
  }
  const frontDoors = plan.doors.filter((d) => d.wall === 'front')
  const sideDoors = plan.doors.filter((d) => d.wall === 'side')
  wall(-W / 2, W / 2, D / 2, true, frontDoors.map((d) => d.x))
  wall(-W / 2, W / 2, -D / 2, true, [])
  wall(-D / 2, D / 2, -W / 2, false, [])
  wall(-D / 2, D / 2, W / 2, false, sideDoors.map((d) => d.z))

  // Door portals stand full height: two posts and a header.
  for (const d of plan.doors) {
    const front = d.wall === 'front'
    for (const s of [-1, 1]) {
      const off = s * (DOOR.width / 2 + 0.18)
      k.box(front ? 0.34 : 0.46, DOOR.height, front ? 0.46 : 0.34, C.blue, d.x + (front ? off : 0), DOOR.height / 2, d.z + (front ? 0 : off))
    }
    k.box(front ? DOOR.width + 0.7 : 0.46, 0.6, front ? 0.46 : DOOR.width + 0.7, C.blue, d.x, DOOR.height + 0.3, d.z)
  }

  // Staging lanes, one behind each door.
  for (const lane of plan.lanes) {
    line(lane.w, 0.12, lane.x, lane.z - lane.d / 2)
    line(lane.w, 0.12, lane.x, lane.z + lane.d / 2)
    line(0.12, lane.d, lane.x - lane.w / 2, lane.z)
    line(0.12, lane.d, lane.x + lane.w / 2, lane.z)
  }
  // Walkway along the back of the staging floor, and the charging pad.
  line(W - SERVICE - 3, 0.9, SERVICE / 2 - 0.5, D / 2 - STAGING - 0.1, '#bfe6cb')
  if (plan.chargers.length) {
    const zs = plan.chargers.map((c) => c.z)
    line(SERVICE - 2.2, Math.max(...zs) - Math.min(...zs) + 3, -W / 2 + SERVICE / 2 - 0.4, (Math.max(...zs) + Math.min(...zs)) / 2, '#d3f1dc')
    for (const c of plan.chargers) {
      k.box(0.55, 1.5, 0.75, '#f3f5fb', c.x, 0.75, c.z, 0.04)
      k.box(0.06, 0.34, 0.5, C.blue, c.x + 0.3, 1.12, c.z)
      k.box(0.06, 0.08, 0.2, '#22c55e', c.x + 0.3, 0.72, c.z)
    }
  }

  // Racking steel: an upright at every bay line on both faces, two beams per level.
  const height = rackHeight(levels)
  for (const row of plan.rows) {
    const length = row.z1 - row.z0
    for (let b = 0; b <= row.bays; b++) {
      for (const s of [-1, 1]) k.box(0.1, height, 0.1, C.blue, row.x + (s * RACK.depth) / 2, height / 2, row.z0 + b * RACK.bay)
    }
    for (let l = 0; l < levels; l++) {
      for (const s of [-1, 1]) k.box(0.07, 0.12, length, '#f29a2e', row.x + (s * RACK.depth) / 2, RACK.first + l * RACK.level, (row.z0 + row.z1) / 2)
    }
    // end guard at the head of the row
    k.box(RACK.depth + 0.3, 0.4, 0.14, C.yellow, row.x, 0.2, row.z1 + 0.22, 0.03)
  }
  return k.build()
}

/* ---------------------------------------------------------------- */
/*  Stock on the racks                                                */
/* ---------------------------------------------------------------- */
const loadGeo = new THREE.BoxGeometry(1.0, 1, 1.1).translate(0, 0.5, 0)
const loadMat = new THREE.MeshLambertMaterial({ color: '#ffffff' })
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _c = new THREE.Color()

function Stock({ plan, setLabel }: { plan: InteriorPlan; setLabel: SetLabel }) {
  useTick()
  const mesh = useRef<THREE.InstancedMesh>(null)
  const live = world.sites[plan.siteId]
  const fill = live.stock / live.capacity
  // Which product owns which stretch of racking: shares of the hall in proportion to units held.
  const zones = useMemo(
    () => stockZones(live.inventory),
    // re-zone only when the product mix itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live.inventory.map((i) => `${i.product}:${Math.round(i.units / 50)}`).join()],
  )
  const zoneOf = (share: number) => zoneAt(zones, share)
  // Re-pack only when the stock picture has actually changed.
  const key = `${Math.round(fill * 500)}|${live.inventory.map((i) => i.status).join()}`

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const room = RACK.level - 0.3
    plan.slots.forEach((slot, i) => {
      // With no product this build knows, the racks still show how full the hall is, in plain cartons.
      const item = zoneOf(slot.share)?.item
      const full = slot.rank < zoneFill(fill, item?.status === 'Low Stock')
      _m.compose(_p.set(slot.x, slot.y, slot.z), _q.identity(), full ? _s.set(1, slot.tall * room, 1) : _s.set(0, 0, 0))
      m.setMatrixAt(i, _m)
      // a little variation from carton to carton
      m.setColorAt(i, _c.set(LOAD_COLOR[item ? PRODUCTS[item.product as ProductKey].look : 'cardboard']).multiplyScalar(0.93 + slot.tall * 0.12))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
    // `key` and `zones` stand for everything read from the live site above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, zones, plan])

  const describe = (e: ThreeEvent<PointerEvent>): Label | null => {
    const slot = e.instanceId === undefined ? undefined : plan.slots[e.instanceId]
    const item = slot && zoneOf(slot.share)?.item
    if (!slot || !item) return null
    const row = plan.rows[slot.row]
    const height = RACK.first + plan.spec.levels * RACK.level
    return { x: row.x, y: height + 0.5, z: slot.z, title: productName(item.product as ProductKey), sub: `${t('{n} units', { n: fmtInt(item.units) }, item.units)} · ${t(item.status)}`, named: true }
  }

  return (
    <instancedMesh
      ref={mesh}
      args={[loadGeo, loadMat, plan.slots.length]}
      castShadow
      receiveShadow
      onPointerMove={(e) => {
        e.stopPropagation()
        if (!cam.dragging) setLabel(describe(e))
      }}
      onPointerOut={() => setLabel(null)}
    />
  )
}

/* ---------------------------------------------------------------- */
/*  Dock doors and the trucks backed up to them                       */
/* ---------------------------------------------------------------- */
const shutterGeo = new THREE.BoxGeometry(DOOR.width, DOOR.height, 0.12)
const lightGeo = new THREE.BoxGeometry(0.5, 0.26, 0.2)
const tagGeo = new THREE.PlaneGeometry(1.5, 1.1)
const holdGeo = new THREE.PlaneGeometry(BOX.w - 0.2, BOX.h - 0.22)
const holdMat = new THREE.MeshStandardMaterial({ color: '#39415a', roughness: 1 })
/** "Bay 2" → "B2": what fits on the plate above a door. */
const short = (label: string) => label.replace(/^(\w)\w*\s*/, '$1')

function DoorUnit({ door, dock, setLabel }: { door: Door; dock: Dock; setLabel: SetLabel }) {
  const front = door.wall === 'front'
  const turn = front ? 0 : Math.PI / 2
  // A bay picked indoors is framed and marked at its door, the truck at it where it stands.
  useEffect(() => {
    const key = spotKey({ kind: 'dock', id: dock.id })
    indoorSpots.set(key, { x: door.x, z: door.z, heading: turn })
    return () => void indoorSpots.delete(key)
  }, [door, dock.id, turn])
  const truckSpot = useRef<Spot>({ x: 0, z: 0 })
  const truckKey = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (truckKey.current) indoorSpots.delete(truckKey.current)
      truckKey.current = null
    },
    [],
  )
  const shutter = useRef<THREE.Mesh>(null)
  const light = useRef<THREE.MeshBasicMaterial>(null)
  const truck = useRef<THREE.Group>(null)
  const open = useRef(0)
  const [carrier, setCarrier] = useState<Truck['carrier'] | null>(null)
  const M = mats()
  // Outward direction of the door, in the plane.
  const [ox, oz] = front ? [0, 1] : [1, 0]

  useFrame((_, dt) => {
    const tr = dockTruck(dock)
    const working = !!tr && tr.phase === 'working'
    const reversing = !!tr && tr.phase === 'docking' && tr.leg === 2
    const want = working && tr!.done < tr!.total ? 1 : 0
    open.current += (want - open.current) * Math.min(1, dt * 1.6)
    if (shutter.current) {
      const s = Math.max(0.05, 1 - open.current * 0.95)
      shutter.current.scale.y = s
      shutter.current.position.y = DOOR.height - (DOOR.height * s) / 2
    }
    light.current?.color.set(LIGHT[dockStatus(dock).tone])

    const g = truck.current
    if (!g) return
    g.visible = !!tr && atDoor(tr)
    const key = g.visible ? spotKey({ kind: 'truck', id: tr!.id }) : null
    if (truckKey.current && truckKey.current !== key) indoorSpots.delete(truckKey.current)
    truckKey.current = key
    if (!key) return
    if (tr!.carrier !== carrier) setCarrier(tr!.carrier)
    // A reversing truck closes the last metres onto the door.
    const leg = tr!.legs[tr!.leg]
    const away = reversing && leg ? (1 - Math.min(1, tr!.s / leg.length)) * REVERSE : 0
    const reach = 0.3 - REAR + away
    g.position.set(door.x + ox * reach, 0, door.z + oz * reach)
    Object.assign(truckSpot.current, { x: g.position.x, z: g.position.z, heading: turn })
    indoorSpots.set(key, truckSpot.current)
  })

  const label = (): Label => ({ x: door.x, y: DOOR.height + 1.6, z: door.z, title: bayName(dock.label), sub: dockStatus(dock).label, key: spotKey({ kind: 'dock', id: dock.id }) })
  const pickDock = pointable(setLabel, label, () => ({ kind: 'dock', id: dock.id }))
  const pickTruck = pointable(
    setLabel,
    () => {
      const tr = dockTruck(dock)
      return tr ? { x: door.x + ox * 5, y: 4.6, z: door.z + oz * 5, title: tr.id, sub: truckStatus(tr).label, key: spotKey({ kind: 'truck', id: tr.id }) } : null
    },
    () => {
      const tr = dockTruck(dock)
      return tr ? { kind: 'truck', id: tr.id } : null
    },
  )

  return (
    <>
      <group position={[door.x, 0, door.z]} rotation-y={turn} {...pickDock}>
        <mesh ref={shutter} geometry={shutterGeo} material={M.shutter} position={[0, DOOR.height / 2, 0]} castShadow />
        <mesh geometry={lightGeo} position={[1.15, DOOR.height + 0.3, -0.3]}>
          <meshBasicMaterial ref={light} color={LIGHT.grey} toneMapped={false} />
        </mesh>
        <mesh geometry={tagGeo} material={decalMat(tagDecal(short(dock.label)))} position={[-0.5, DOOR.height + 0.32, -0.25]} rotation-y={Math.PI} />
        {/* generous target so the doorway itself is easy to point at */}
        <mesh position={[0, DOOR.height / 2, 0]}>
          <boxGeometry args={[DOOR.width + 0.6, DOOR.height, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <group ref={truck} rotation-y={turn} visible={false} {...pickTruck}>
        {carrier && (
          <>
            <mesh geometry={truckGeo(carrier)} material={M.vc} castShadow receiveShadow />
            <mesh geometry={trailerDecalGeo()} material={decalMat(trailerDecal(carrier))} />
            <mesh geometry={holdGeo} material={holdMat} position={[0, BOX.y, REAR - 0.03]} rotation-y={Math.PI} />
          </>
        )}
      </group>
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Forklifts at work indoors                                         */
/* ---------------------------------------------------------------- */
interface Point {
  x: number
  z: number
}
/** Where each indoor forklift is right now, for the label that follows the pointer. */
const whereabouts = new Map<string, Point>()
const SPEED = 2.9
const TURN = 3.4
const HANDLE = 1.3

/**
 * One of the site's forklifts as it is seen from inside. Which truck it serves
 * and whether it is charging come from the world; the trips between that
 * truck's door and the racking are played out here, since the yard simulation
 * does not model the hall.
 */
function IndoorForklift({ data, index, plan, setLabel }: { data: ForkliftData; index: number; plan: InteriorPlan; setLabel: SetLabel }) {
  const group = useRef<THREE.Group>(null)
  const forks = useRef<THREE.Group>(null)
  const load = useRef<THREE.Mesh>(null)
  const M = mats()
  const { width: W } = plan.spec
  // Where it is, for framing it when picked; gone with it.
  const spot = spotKey({ kind: 'forklift', id: data.id })
  useEffect(() => () => void indoorSpots.delete(spot), [spot])

  const rig = useRef<{ x: number; z: number; heading: number; lift: number; carrying: boolean; path: Point[]; face: number | null; wait: number; job: string | null; leg: 'out' | 'back' | 'park' | 'parked'; trips: number } | null>(null)

  const home = (): Point & { heading: number } => {
    const spot = plan.chargers.find((c) => c.id === data.chargerId) ?? plan.chargers[index % Math.max(1, plan.chargers.length)]
    return { x: (spot?.x ?? -W / 2 + 1.1) + 2.3, z: spot?.z ?? 0, heading: Math.PI / 2 }
  }
  /** Waypoints from a door's trailer to a rack face, by way of the cross aisle. */
  const trip = (door: Door, n: number) => {
    const aisle = plan.aisles[Math.floor((((Math.sin((index + 1) * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1 * plan.aisles.length)]
    const depth = ((Math.sin((index + 1) * 39.3468 + n * 11.135) * 43758.5453) % 1 + 1) % 1
    const slotZ = aisle.z0 + 1.4 + depth * (aisle.z1 - aisle.z0 - 2.8)
    const side = n % 2 ? 1 : -1
    const path: Point[] =
      door.wall === 'front'
        ? [
            { x: door.x, z: door.z + 2.4 },
            { x: door.x, z: plan.crossZ },
            { x: aisle.x, z: plan.crossZ },
            { x: aisle.x, z: slotZ },
          ]
        : [
            { x: door.x + 2.4, z: door.z },
            { x: door.x - STAGING - 1.8, z: door.z },
            { x: door.x - STAGING - 1.8, z: plan.crossZ },
            { x: aisle.x, z: plan.crossZ },
            { x: aisle.x, z: slotZ },
          ]
    return { path, face: (side * Math.PI) / 2 }
  }

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const truck = data.truckId ? world.trucks.find((k) => k.id === data.truckId && k.phase === 'working') : undefined
    const door = truck ? plan.doors.find((d) => d.dockId === truck.dockId) : undefined
    const job = door ? door.dockId : null

    let r = rig.current
    if (!r) {
      const h = home()
      r = rig.current = { x: h.x, z: h.z, heading: h.heading, lift: 0, carrying: false, path: [], face: null, wait: 0, job: null, leg: 'parked', trips: index }
      if (door) {
        // Already on a job when we walk in: start out on the floor, part-way through a trip.
        const start = trip(door, r.trips)
        const at = start.path[Math.min(2, start.path.length - 1)]
        Object.assign(r, { x: at.x, z: at.z, job, leg: 'out', path: start.path.slice(start.path.length - 1), face: start.face, carrying: truck!.flow === 'inbound' })
      }
    }

    if (job !== r.job) {
      // New orders: head for the new door, or back to the charger.
      r.job = job
      r.wait = 0
      r.face = null
      r.lift = 0
      if (door) {
        const next = trip(door, r.trips)
        r.leg = 'back'
        r.carrying = false
        // back along the door's own approach: two waypoints for a front door, three for a side one
        r.path = [{ x: r.x, z: plan.crossZ }, ...next.path.slice(0, door.wall === 'front' ? 2 : 3).reverse()]
      } else {
        const h = home()
        r.leg = 'park'
        r.carrying = false
        r.path = [
          { x: r.x, z: plan.crossZ },
          { x: h.x + 1.5, z: plan.crossZ },
          { x: h.x + 1.5, z: h.z },
          { x: h.x, z: h.z },
        ]
      }
    }

    if (r.wait > 0) {
      // Handling a pallet: turn to the rack if there is one, raise, swap, lower.
      r.wait -= dt
      const phase = 1 - Math.max(0, r.wait) / HANDLE
      r.lift = Math.sin(Math.PI * Math.min(1, phase))
      if (r.face !== null) r.heading += Math.atan2(Math.sin(r.face - r.heading), Math.cos(r.face - r.heading)) * Math.min(1, dt * TURN * 1.6)
      if (r.wait <= 0 && door && truck) {
        r.lift = 0
        const inbound = truck.flow === 'inbound'
        if (r.leg === 'out') {
          // at the rack: an inbound pallet is put away, an outbound one is picked
          r.carrying = !inbound
          r.leg = 'back'
          r.path = trip(door, r.trips).path.slice(0, -1).reverse()
          r.face = null
        } else {
          // at the trailer
          r.carrying = inbound
          r.trips++
          const next = trip(door, r.trips)
          r.leg = 'out'
          r.path = next.path.slice(1)
          r.face = next.face
        }
      }
    } else if (r.path.length) {
      const target = r.path[0]
      const dx = target.x - r.x
      const dz = target.z - r.z
      const dist = Math.hypot(dx, dz)
      const want = Math.atan2(dx, dz)
      const off = Math.atan2(Math.sin(want - r.heading), Math.cos(want - r.heading))
      if (dist > 0.05) r.heading += off * Math.min(1, dt * TURN)
      // Ease off through a turn rather than sliding sideways.
      const step = Math.min(dist, SPEED * dt * Math.max(0.15, Math.cos(off)))
      if (dist > 1e-3) {
        r.x += (dx / dist) * step
        r.z += (dz / dist) * step
      }
      if (dist < 0.08) {
        r.path.shift()
        if (!r.path.length) {
          if (r.leg === 'park') {
            r.leg = 'parked'
            r.face = home().heading
          } else if (r.leg === 'out' || r.leg === 'back') r.wait = HANDLE
        }
      }
    } else if (r.leg === 'parked' && r.face !== null) {
      r.heading += Math.atan2(Math.sin(r.face - r.heading), Math.cos(r.face - r.heading)) * Math.min(1, dt * TURN)
    } else if (door && r.leg === 'back') {
      r.wait = HANDLE
    }

    const g = group.current
    if (!g || !forks.current || !load.current) return
    g.position.set(r.x, 0, r.z)
    g.rotation.y = r.heading
    whereabouts.set(data.id, r)
    indoorSpots.set(spot, r)
    forks.current.position.y = r.lift * FORK_TRAVEL
    load.current.visible = r.carrying
  })

  const pick = pointable(
    setLabel,
    () => {
      const at = whereabouts.get(data.id)
      return at ? { x: at.x, y: 3.1, z: at.z, title: data.id, sub: forkliftStatus(data, true).label, key: spot } : null
    },
    () => ({ kind: 'forklift', id: data.id }),
  )

  return (
    <group ref={group} {...pick}>
      <mesh geometry={forkliftBodyGeo()} material={M.vc} castShadow receiveShadow />
      <group ref={forks}>
        <mesh geometry={forkliftForksGeo()} material={M.vc} castShadow />
        <mesh ref={load} geometry={palletGeo('cardboard:0')} material={M.vc} position={[0, 0.11, FORK_REACH]} visible={false} castShadow />
      </group>
    </group>
  )
}

/** A charger, drawn with the shell: this is where it is pointed at and picked, with some room round its post. */
function ChargerPost({ id, x, z, setLabel }: { id: string; x: number; z: number; setLabel: SetLabel }) {
  const ref: EntityRef = { kind: 'charger', id }
  const pick = pointable(
    setLabel,
    () => {
      const [title, sub] = labelOf(ref) ?? []
      return title === undefined ? null : { x, y: 2.2, z, title, sub: sub!, key: spotKey(ref) }
    },
    () => ref,
  )
  return (
    <mesh position={[x + 0.1, 0.85, z]} {...pick}>
      <boxGeometry args={[1, 1.7, 1.3]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

/* ---------------------------------------------------------------- */
/*  Hover and pick                                                    */
/* ---------------------------------------------------------------- */
/** The pick, marked where it stands in the hall as it is in the yard: brackets and its pill; a pick that waited for its place is framed once it has one. */
function Picked() {
  useTick()
  useFrame(framePlaced)
  const selection = useStore((s) => s.selection) as EntityRef | null
  const size = selection && pickedSize(selection.kind)
  if (!selection || !size) return null
  return <Marker key={spotKey(selection)} place={(out) => placePicked(selection, out)} size={size} text={labelOf(selection)} selected through={showsThrough(selection.kind)} />
}

/** What the pointer is on; nothing while that is the pick, whose own pill stands there. */
function HoverPill({ label }: { label: Label }) {
  const picked = useStore((s) => (s.selection ? spotKey(s.selection) : null))
  if (label.key && label.key === picked) return null
  return (
    <group position={[label.x, label.y, label.z]}>
      <SceneHtml zIndexRange={[40, 0]} style={{ pointerEvents: 'none' }}>
        <div className={label.named ? 'world-pill world-pill--name' : 'world-pill'}>
          <b>{label.title}</b>
          <span>{label.sub}</span>
        </div>
      </SceneHtml>
    </group>
  )
}

/* ---------------------------------------------------------------- */
/*  The hall                                                          */
/* ---------------------------------------------------------------- */
const floorMat = new THREE.MeshLambertMaterial({ color: '#f2f4fa' })

/**
 * Inside one warehouse, at true scale. The hall stands on its own, away from
 * the yard, and shows the same live site: its stock on the racks, its docks
 * as doors, its trucks backed up outside and its forklifts working between
 * the two.
 */
export function InteriorScene({ id }: { id: SiteId }) {
  const docks = useMemo(() => world.docks.filter((d) => d.siteId === id), [id])
  const forklifts = useMemo(() => world.forklifts.filter((f) => f.siteId === id), [id])
  const plan = useMemo(
    () =>
      planInterior(
        id,
        docks,
        world.chargers.filter((c) => c.siteId === id),
      ),
    [id, docks],
  )
  const shell = useMemo(() => buildShell(plan), [plan])
  useEffect(() => () => shell.dispose(), [shell])
  // Chargers are part of the shell; a pick of one (from a forklift's card) is marked at its post.
  useEffect(() => {
    const keys = plan.chargers.map((c) => {
      const key = spotKey({ kind: 'charger', id: c.id })
      indoorSpots.set(key, { x: c.x + 0.03, z: c.z })
      return key
    })
    return () => keys.forEach((key) => indoorSpots.delete(key))
  }, [plan])
  const [label, setLabel] = useState<Label | null>(null)
  const M = mats()
  const { width: W, depth: D } = plan.spec
  const hasSide = plan.doors.some((d) => d.wall === 'side')

  return (
    <group position={[INDOOR.x, 0, INDOOR.z]}>
      {/* open ground, then the dock aprons, then the slab */}
      <mesh material={M.ground} position={[0, -0.03, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[W + 900, D + 900]} />
      </mesh>
      <mesh material={M.yard} position={[0, -0.01, D / 2 + 15]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[W + 34, 30]} />
      </mesh>
      {hasSide && (
        <mesh material={M.yard} position={[W / 2 + 15, -0.012, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[30, D + 4]} />
        </mesh>
      )}
      <mesh material={floorMat} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[W, D]} />
      </mesh>

      <mesh geometry={shell} material={M.vc} castShadow receiveShadow />
      <Stock plan={plan} setLabel={setLabel} />
      {plan.doors.map((door) => {
        const dock = docks.find((d) => d.id === door.dockId)
        return dock ? <DoorUnit key={door.dockId} door={door} dock={dock} setLabel={setLabel} /> : null
      })}
      {plan.chargers.map((c) => (
        <ChargerPost key={c.id} {...c} setLabel={setLabel} />
      ))}
      {forklifts.map((f, i) => (
        <IndoorForklift key={f.id} data={f} index={i} plan={plan} setLabel={setLabel} />
      ))}

      <Picked />
      {label && <HoverPill label={label} />}
    </group>
  )
}
