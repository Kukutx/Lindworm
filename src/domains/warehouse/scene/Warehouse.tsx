import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type * as THREE from 'three'
import { SITES, groundY } from '../data/sites'
import { dockTruck } from '../sim/view'
import { world } from '../sim/world'
import type { SiteId } from '../types'
import { buildSite } from './buildings'
import { pickable } from '../../../scene/interaction'
import { mats } from '../../../scene/materials'
import { chargerGeo } from './models'

/** One managed site: its building, dock bays and forklift chargers. */
export function Warehouse({ id }: { id: SiteId }) {
  const site = SITES[id]
  const building = useMemo(() => buildSite(id), [id])
  const pick = useMemo(() => pickable({ kind: 'site', id }), [id])
  const docks = useMemo(() => world.docks.filter((d) => d.siteId === id), [id])
  const chargers = useMemo(() => world.chargers.filter((c) => c.siteId === id), [id])
  const raised = useRef<number[]>([])
  const M = mats()

  // Roller doors (where a site has them) lift while their bay is being worked.
  useFrame((_, dt) => {
    const shutters = building.userData.shutters as THREE.Mesh[] | undefined
    if (!shutters) return
    docks.forEach((dock, i) => {
      const s = shutters[i]
      if (!s) return
      const truck = dockTruck(dock)
      const want = truck && truck.phase === 'working' && truck.done < truck.total ? 1 : 0
      const now = (raised.current[i] ?? 0) + (want - (raised.current[i] ?? 0)) * Math.min(1, dt * 1.5)
      raised.current[i] = now
      const h = (s.geometry as THREE.BoxGeometry).parameters.height
      s.scale.y = Math.max(0.05, 1 - now * 0.95)
      s.position.y = h - (h * s.scale.y) / 2
    })
  })

  return (
    <>
      <primitive object={building} position={[site.origin[0], 0, site.origin[1]]} {...pick} />
      {docks.map((d) => (
        <DockBay key={d.id} id={d.id} x={d.x} z={d.z} heading={d.heading} />
      ))}
      {chargers.map((c) => (
        <mesh
          key={c.id}
          geometry={chargerGeo()}
          material={M.vc}
          position={[c.x, groundY(c.siteId, c.x, c.z), c.z]}
          castShadow
          receiveShadow
          {...pickable({ kind: 'charger', id: c.id })}
        />
      ))}
    </>
  )
}

/** Invisible slab over a truck bay so the painted box itself is clickable. */
function DockBay({ id, x, z, heading }: { id: string; x: number; z: number; heading: number }) {
  const pick = useMemo(() => pickable({ kind: 'dock', id }), [id])
  return (
    <mesh position={[x + Math.sin(heading) * 0.2, 0.06, z + Math.cos(heading) * 0.2]} rotation-y={heading} {...pick}>
      <boxGeometry args={[3.6, 0.08, 10.2]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}
