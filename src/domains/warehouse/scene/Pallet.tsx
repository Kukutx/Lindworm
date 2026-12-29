import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { swing } from '../../../app/motion'
import { PRODUCTS } from '../data/catalog'
import { world } from '../sim/world'
import type { Pallet as PalletData } from '../types'
import { cam } from '../../../scene/camera'
import { pickable } from '../../../scene/interaction'
import { mats } from '../../../scene/materials'
import { PALLET_SIZE, palletGeo, pinGeo } from './models'

const pinMat = new THREE.MeshStandardMaterial({ color: '#2f6bf6', roughness: 0.45 })
const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
const eyeGeo = new THREE.CircleGeometry(0.2, 24)
/** How far above its pallet's top a location pin reaches at the top of its bob, in metres: what a pill naming the pallet clears. */
export const PIN_TOP = 2.7

/** A staged pallet. Flagged ones carry a floating location marker. */
export function Pallet({ data, index }: { data: PalletData; index: number }) {
  const look = PRODUCTS[data.product].look
  const pick = useMemo(() => pickable({ kind: 'pallet', id: data.id }), [data.id])
  return (
    <>
      <mesh
        geometry={palletGeo(`${look}:${(index % 3 === 1 ? 1 : 0) as 0 | 1}`)}
        material={mats().vc}
        position={[data.x, 0, data.z]}
        rotation-y={data.rot}
        castShadow
        receiveShadow
        {...pick}
      />
      {data.pin && <Marker x={data.x} y={PALLET_SIZE[look][1] + 0.28} z={data.z} phase={index} pick={pick} />}
    </>
  )
}

/** Location pin: bobs gently (still, with less motion) and always faces the camera. It picks the pallet it marks. */
function Marker({ x, y, z, phase, pick }: { x: number; y: number; z: number; phase: number; pick: ReturnType<typeof pickable> }) {
  const group = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    g.position.y = y + 0.14 + swing(clock.elapsedTime, 1.5, phase * 1.7) * 0.13
    g.rotation.y = cam.az
  })
  return (
    <group ref={group} position={[x, y, z]} scale={1.42} {...pick}>
      <mesh geometry={pinGeo()} material={pinMat} castShadow />
      <mesh geometry={eyeGeo} material={eyeMat} position={[0, 1.05, 0.236]} />
      <mesh geometry={eyeGeo} material={eyeMat} position={[0, 1.05, -0.236]} rotation-y={Math.PI} />
    </group>
  )
}

export function Pallets() {
  return (
    <>
      {world.pallets.map((p, i) => (
        <Pallet key={p.id} data={p} index={i} />
      ))}
    </>
  )
}
