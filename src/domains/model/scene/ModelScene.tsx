import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang, useStore } from '../../../store/useStore'
import { pickable } from '../../../scene/interaction'
import type { Twin } from '../twin'
import { refOf, say } from '../words'
import { Crowd } from './crowd'
import { Flows } from './flows'
import { Plans } from './plans'
import { floorAt } from '../storeys'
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

/** The town it stands in, once its file is there. */
function Town({ twin, around }: { twin: Twin; around: Around }) {
  useEffect(() => void around.load(), [around])
  const found = useAround(around)
  const view = useMemo(() => {
    if (!found) return null
    const { focus } = placeOf(twin.model.places[0], '')
    const { origin } = twin.model.places[0]
    return new TownView(found.town, twin.model.surroundings, [origin[0] + focus[0], origin[1] + focus[1]])
  }, [found, twin])
  useEffect(() => () => view?.dispose(), [view])
  useFrame((_, dt) => view?.update(Math.min(dt, 0.1)))
  const chosen = useStore((s) => (s.selection?.kind === BUILDING ? s.selection.id : null))
  useEffect(() => view?.choose(chosen === null ? null : Number(chosen)), [view, chosen])
  // What is pointed at is found among the buildings' outlines, not their triangles.
  const picker = useMemo(() => {
    const object = new THREE.Object3D()
    object.raycast = ({ ray }, hits) => {
      const hit = found?.shade.cast(ray.origin.toArray(), ray.direction.toArray())
      if (hit) hits.push({ distance: hit.t, point: ray.at(hit.t, new THREE.Vector3()), object, instanceId: hit.index })
    }
    return object
  }, [found])
  const pick = useMemo(() => pickable((e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? null : { kind: BUILDING, id: String(e.instanceId) })), [])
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
  const routes = useMemo(() => paintRoutes(twin.model), [twin])
  const hidden = useStore((s) => s.hidden)
  const kinds = Object.keys(twin.model.types).filter((type) => !hidden.includes(type))
  useFrame(() => {
    for (const line of routes.children) {
      const y = floorAt(twin, line.userData.place, line.userData.floor)
      line.visible = y !== null
      if (y !== null) line.position.y = y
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
