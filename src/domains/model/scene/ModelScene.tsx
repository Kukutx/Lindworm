import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang, useStore } from '../../../store/useStore'
import { inPhoneLayout } from '../../../app/layout'
import { cam } from '../../../scene/camera'
import { pickable } from '../../../scene/interaction'
import { idIn } from '../../../twin/cityTiles'
import type { Point } from '../../../twin/outline'
import type { Relief } from '../../../twin/relief'
import type { Twin } from '../twin'
import { refOf, say } from '../words'
import { Crowd } from './crowd'
import { Flows } from './flows'
import { Plans } from './plans'
import { floorAt, groundUnder } from '../storeys'
import { placeOf } from '../frame'
import { BUILDING, useAround, type Around } from '../surroundings'
import { TownView } from './town'
import { WHOLE, buildPlace, openGround, paintRoutes } from './ground'

/** Room for this many of a type before its meshes are made anew, larger. */
const roomFor = (n: number) => (n <= 8 ? 8 : 2 ** Math.ceil(Math.log2(n)))

/** Everything of one type, picked by instance. */
function Things({ twin, type }: { twin: Twin; type: string }) {
  const [room, setRoom] = useState(() => roomFor(twin.state.ofType(type).length))
  const crowd = useMemo(() => new Crowd(twin, type, room), [twin, type, room])
  useEffect(() => () => crowd.dispose(), [crowd])
  const pick = useMemo(
    () =>
      pickable((e: ThreeEvent<PointerEvent | MouseEvent>) => {
        const entity = crowd.at(e.instanceId)
        return entity && refOf(entity)
      }),
    [crowd],
  )
  useFrame((_, dt) => {
    const n = twin.state.ofType(type).length
    if (n > crowd.capacity) setRoom(roomFor(n))
    crowd.update(Math.min(dt, 0.1))
  })
  return <primitive object={crowd.group} {...pick} />
}

/** The parts of a type that have each thing's own outline. */
function Outlined({ twin, type }: { twin: Twin; type: string }) {
  const plans = useMemo(() => new Plans(twin, type), [twin, type])
  useEffect(() => () => plans.dispose(), [plans])
  const pick = useMemo(
    () =>
      pickable((e: ThreeEvent<PointerEvent | MouseEvent>) => {
        const entity = plans.at(e.object, e.instanceId)
        return entity && refOf(entity)
      }),
    [plans],
  )
  useFrame((_, dt) => plans.update(Math.min(dt, 0.1)))
  return <primitive object={plans.group} {...pick} />
}

/** The buildings of one place, which stand for it when picked, on its floor. */
function Place({ twin, id }: { twin: Twin; id: string }) {
  const lang = useLang()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the words on the floor are the reader's
  const group = useMemo(() => buildPlace(twin.model.places.find((p) => p.id === id)!, (text) => say(twin, text)), [twin, id, lang])
  useFrame(() => {
    group.position.setY(groundUnder(twin, id, group.position.x, group.position.z))
    if (!twin.levels.has(id)) return
    for (const part of group.children) {
      // The ground and the walls round it all make way for a storey shown by itself.
      const y = floorAt(twin, id, part.name === WHOLE ? null : part.name)
      part.visible = y !== null
      if (y !== null) part.position.y = y
    }
  })
  // The floor is open ground: only what stands on it is the place's.
  const pick = useMemo(() => pickable((e: ThreeEvent<PointerEvent | MouseEvent>) => (e.object.name === 'structures' && e.object.parent?.visible ? { kind: 'site', id } : null)), [id])
  return <primitive object={group} {...pick} />
}

function Running({ twin }: { twin: Twin }) {
  const flows = useMemo(() => new Flows(twin), [twin])
  const ref = useRef(flows)
  useEffect(() => {
    ref.current = flows
    return () => flows.dispose()
  }, [flows])
  useFrame((_, dt) => ref.current.update(Math.min(dt, 0.1)))
  return <primitive object={flows.group} />
}

/** Seconds between two looks at which squares of a town are in view. */
const LOOK_EVERY = 0.25
/** Px to a metre below which a town is seen from afar: a house is two or three of them wide. */
const LEAST_SCALE = 0.25
/** Most squares there in full at a time. */
const MOST = { desk: 48, phone: 20 }
/** More buildings than any part of a town has. */
const A_PIECE = 1e6

/** Where on the level of the view a point of the land is seen: a hill comes into view before the ground it stands on, a valley after. */
function seenFrom(camera: THREE.Camera, land: Relief | null) {
  if (!land) return undefined
  const way = camera instanceof THREE.OrthographicCamera ? camera.getWorldDirection(new THREE.Vector3()) : null
  const { x: cx, y: cy, z: cz } = camera.position
  return ([x, z]: Point): Point => {
    const high = land.at(x, z) - cam.y
    if (way) return [x - (way.x * high) / way.y, z - (way.z * high) / way.y]
    const by = (cy - cam.y) / Math.max(1, cy - cam.y - high)
    return [cx + (x - cx) * by, cz + (z - cz) * by]
  }
}

/** The town it stands in, once its file is there. */
function Town({ twin, around }: { twin: Twin; around: Around }) {
  useEffect(() => void around.load(), [around])
  const found = useAround(around)
  const there = found !== null
  const view = useMemo(() => {
    if (!there) return null
    const { focus } = placeOf(twin.model.places[0], '')
    const { origin } = twin.model.places[0]
    return new TownView(twin.model.surroundings, [origin[0] + focus[0], origin[1] + focus[1]])
  }, [there, twin])
  useEffect(() => () => view?.dispose(), [view])
  const land = found?.land ?? null
  useEffect(() => void view?.lie(land), [view, land])
  const city = found?.city
  useEffect(() => void (city && view?.show(city)), [view, city])
  const pieces = found?.pieces
  useEffect(() => void (pieces && view?.keep(pieces, city ? [cam.x, cam.z] : undefined)), [view, city, pieces])
  // What is in view is there in full where it is large enough to be told apart, some of it at a time on a phone.
  const looked = useRef(0)
  useFrame(({ clock, camera }, dt) => {
    view?.update(Math.min(dt, 0.1))
    if (!city || clock.elapsedTime - looked.current < LOOK_EVERY) return
    looked.current = clock.elapsedTime
    const c = cam.corners
    const most = cam.zoom * cam.scale < LEAST_SCALE ? 0 : inPhoneLayout() ? MOST.phone : MOST.desk
    around.look([[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]], [cam.x, cam.z], most, seenFrom(camera, found.land))
  })
  const chosen = useStore((s) => (s.selection?.kind === BUILDING ? s.selection.id : null))
  useEffect(() => {
    const ref = chosen === null ? null : { kind: BUILDING, id: chosen }
    around.pick(ref)
    view?.choose(ref ? around.building(ref) : undefined)
  }, [view, around, chosen, pieces])
  // What is pointed at is found among the buildings' outlines, not their triangles.
  const picker = useMemo(() => {
    const object = new THREE.Object3D()
    object.raycast = ({ ray }, hits) => {
      const hit = around.meet(ray.origin.toArray(), ray.direction.toArray())
      // A number no other building of the town has, by which one is told from the next as the pointer moves.
      if (hit?.piece) hits.push({ distance: hit.t, point: ray.at(hit.t, new THREE.Vector3()), object, instanceId: hit.piece.no * A_PIECE + hit.index })
    }
    return object
  }, [around])
  const pick = useMemo(
    () =>
      pickable((e: ThreeEvent<PointerEvent | MouseEvent>) => {
        const piece = e.instanceId === undefined ? undefined : [...(around.now?.pieces.values() ?? [])].find(({ no }) => no === Math.floor(e.instanceId! / A_PIECE))
        return piece ? { kind: BUILDING, id: idIn(piece.key, e.instanceId! % A_PIECE) } : null
      }),
    [around],
  )
  if (!view) return null
  return (
    <>
      <primitive object={view.group} />
      <primitive object={picker} {...pick} />
    </>
  )
}

export function ModelScene({ twin, around }: { twin: Twin; around: Around }) {
  const ground = useMemo(() => openGround(twin.model), [twin])
  // Open ground goes on where the land is not known, under the lowest of it.
  useFrame(() => void (ground.position.setY((twin.land ? twin.land.low - 2 : 0) - 0.02)))
  const routes = useMemo(() => paintRoutes(twin.model), [twin])
  const hidden = useStore((s) => s.hidden)
  const kinds = Object.keys(twin.model.types).filter((type) => !hidden.includes(type))
  useFrame(() => {
    for (const line of routes.children) {
      const y = floorAt(twin, line.userData.place, line.userData.floor)
      line.visible = y !== null
      if (y !== null) line.position.y = y + groundUnder(twin, line.userData.place, line.position.x, line.position.z)
    }
  })
  return (
    <>
      <primitive object={ground} />
      {twin.model.surroundings && <Town twin={twin} around={around} />}
      <primitive object={routes} />
      {twin.model.places.map((p) => (
        <Place key={p.id} twin={twin} id={p.id} />
      ))}
      <Running twin={twin} />
      {kinds.map((type) => (
        <Things key={type} twin={twin} type={type} />
      ))}
      {kinds
        .filter((type) => Plans.of(twin, type).length)
        .map((type) => (
          <Outlined key={type} twin={twin} type={type} />
        ))}
    </>
  )
}
