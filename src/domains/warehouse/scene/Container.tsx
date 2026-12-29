import { useMemo } from 'react'
import { world } from '../sim/world'
import type { Container as ContainerData } from '../types'
import { pickable } from '../../../scene/interaction'
import { decalMat, letteringDecal, mats } from '../../../scene/materials'
import { containerGeo } from './models'

/** A 20 ft sea container in the yard, optionally lettered with its line. */
export function Container({ data }: { data: ContainerData }) {
  const pick = useMemo(() => pickable({ kind: 'container', id: data.id }), [data.id])
  return (
    <group position={[data.x, data.y, data.z]} rotation-y={data.rot} {...pick}>
      <mesh geometry={containerGeo(data.color)} material={mats().vc} castShadow receiveShadow />
      {data.lettering && (
        <mesh position={[0, 1.38, 1.255]} material={decalMat(letteringDecal(data.line), true)}>
          <planeGeometry args={[4.6, 1.15]} />
        </mesh>
      )}
    </group>
  )
}

export function Containers() {
  return (
    <>
      {world.containers.map((c) => (
        <Container key={c.id} data={c} />
      ))}
    </>
  )
}
