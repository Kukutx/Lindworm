import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { lit } from '../../../app/motion'
import { groundY } from '../data/sites'
import { world } from '../sim/world'
import { pickable } from '../../../scene/interaction'
import { decalMat, mats } from '../../../scene/materials'
import { trailerDecal } from './decals'
import { BOX, trailerDecalGeo, truckGeo } from './models'

const REAR = BOX.z - BOX.d / 2
const DOOR_W = BOX.w / 2 - 0.05
const DOOR_H = BOX.h - 0.22
const doorGeo = new THREE.BoxGeometry(DOOR_W, DOOR_H, 0.05)
const holdGeo = new THREE.PlaneGeometry(BOX.w - 0.2, DOOR_H)
const holdMat = new THREE.MeshStandardMaterial({ color: '#39415a', roughness: 1 })
const hazardGeo = new THREE.BoxGeometry(0.26, 0.16, 0.08)
const hazardMat = new THREE.MeshBasicMaterial({ color: '#ffb020', toneMapped: false })
const HAZARDS: [number, number, number][] = [
  [-1.08, 1.0, 4.46],
  [1.08, 1.0, 4.46],
  [-1.05, 1.2, REAR - 0.06],
  [1.05, 1.2, REAR - 0.06],
]
const SWING = 1.9
/** At a raised dock the doors are pinned back along the trailer so it can meet the shelter. */
const SWING_FLAT = 4.5

/** A delivery truck bound to one recyclable slot in the simulation. */
export function Truck({ slot }: { slot: number }) {
  const group = useRef<THREE.Group>(null)
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const hold = useRef<THREE.Mesh>(null)
  const hazards = useRef<THREE.Group>(null)
  const open = useRef(0)
  const truck = world.trucks[slot]
  const [carrier, setCarrier] = useState(truck.carrier)
  const pick = useMemo(
    () =>
      pickable(() => {
        const t = world.trucks[slot]
        return t.phase === 'scheduled' ? null : { kind: 'truck', id: t.id }
      }),
    [slot],
  )

  useFrame(({ clock }, dt) => {
    const g = group.current
    if (!g) return
    const t = world.trucks[slot]
    const here = t.phase !== 'scheduled'
    g.visible = here
    if (!here) {
      g.position.y = -400
      open.current = 0
      return
    }
    g.position.set(t.x, 0, t.z)
    g.rotation.y = t.heading
    if (t.carrier !== carrier) setCarrier(t.carrier)

    // Rear doors swing open while the truck is being worked at the dock.
    const want = t.phase === 'working' && t.done < t.total ? 1 : 0
    open.current += (want - open.current) * Math.min(1, dt * 2.2)
    const a = open.current * (groundY(t.siteId, t.x - Math.sin(t.heading) * 5, t.z - Math.cos(t.heading) * 5) > 0 ? SWING_FLAT : SWING)
    if (left.current) left.current.rotation.y = a
    if (right.current) right.current.rotation.y = -a
    if (hold.current) hold.current.visible = open.current > 0.04

    // Hazard lights flash while checking in at the gate and while reversing onto the bay (steady, with less motion).
    const warn = t.phase === 'gate' || (t.phase === 'docking' && t.leg === 2)
    if (hazards.current) hazards.current.visible = warn && lit(clock.elapsedTime, 2.6, 0.55)
  })

  const M = mats()
  return (
    <group ref={group} visible={false} {...pick}>
      <mesh geometry={truckGeo(carrier)} material={M.vc} castShadow receiveShadow />
      <mesh geometry={trailerDecalGeo()} material={decalMat(trailerDecal(carrier))} />
      <mesh ref={hold} geometry={holdGeo} material={holdMat} position={[0, BOX.y, REAR - 0.03]} rotation-y={Math.PI} visible={false} />
      <group ref={hazards} visible={false}>
        {HAZARDS.map((p, i) => (
          <mesh key={i} geometry={hazardGeo} material={hazardMat} position={p} />
        ))}
      </group>
      <group ref={left} position={[-BOX.w / 2 + 0.03, BOX.y, REAR - 0.05]}>
        <mesh geometry={doorGeo} material={M.white} position={[DOOR_W / 2, 0, 0]} castShadow />
      </group>
      <group ref={right} position={[BOX.w / 2 - 0.03, BOX.y, REAR - 0.05]}>
        <mesh geometry={doorGeo} material={M.white} position={[-DOOR_W / 2, 0, 0]} castShadow />
      </group>
    </group>
  )
}

export function Trucks() {
  return (
    <>
      {world.trucks.map((t) => (
        <Truck key={t.slot} slot={t.slot} />
      ))}
    </>
  )
}
