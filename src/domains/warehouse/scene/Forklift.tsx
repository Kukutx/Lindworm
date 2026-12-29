import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { lit } from '../../../app/motion'
import { groundY } from '../data/sites'
import { world } from '../sim/world'
import type { Forklift as ForkliftData } from '../types'
import { pickable } from '../../../scene/interaction'
import { mats } from '../../../scene/materials'
import { FORK_REACH, FORK_TRAVEL, forkliftBodyGeo, forkliftForksGeo, palletGeo } from './models'

const beaconGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.14, 12)
const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff9a1f', toneMapped: false })

/** A counterbalance forklift; the carriage and any carried pallet ride the mast. */
export function Forklift({ data }: { data: ForkliftData }) {
  const group = useRef<THREE.Group>(null)
  const forks = useRef<THREE.Group>(null)
  const load = useRef<THREE.Mesh>(null)
  const beacon = useRef<THREE.Mesh>(null)
  const pick = useMemo(() => pickable({ kind: 'forklift', id: data.id }), [data.id])
  const M = mats()

  useFrame(({ clock }) => {
    const g = group.current
    if (!g || !forks.current || !load.current) return
    g.position.set(data.x, groundY(data.siteId, data.x, data.z), data.z)
    g.rotation.y = data.heading
    forks.current.position.y = data.lift * FORK_TRAVEL
    const l = load.current
    // amber beacon strobes whenever the truck is off its charger (steady, with less motion)
    if (beacon.current) beacon.current.visible = data.state !== 'charging' && lit(clock.elapsedTime, 1.8, 0.35, data.homeX)
    l.visible = !!data.carrying
    if (data.carrying) {
      const geo = palletGeo(`${data.carrying}:0`)
      if (l.geometry !== geo) l.geometry = geo
    }
  })

  return (
    <group ref={group} {...pick}>
      <mesh geometry={forkliftBodyGeo()} material={M.vc} castShadow receiveShadow />
      <mesh ref={beacon} geometry={beaconGeo} material={beaconMat} position={[0.38, 2.46, -0.7]} visible={false} />
      <group ref={forks}>
        <mesh geometry={forkliftForksGeo()} material={M.vc} castShadow />
        <mesh ref={load} geometry={palletGeo('cardboard:0')} material={M.vc} position={[0, 0.11, FORK_REACH]} visible={false} castShadow />
      </group>
    </group>
  )
}

export function Forklifts() {
  return (
    <>
      {world.forklifts.map((f) => (
        <Forklift key={f.id} data={f} />
      ))}
    </>
  )
}
