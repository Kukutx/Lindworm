import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { swing } from '../../../app/motion'
import { LAYOUTS, groundY } from '../data/sites'
import { chargerStatus, dockStatus } from '../sim/view'
import { world } from '../sim/world'

// Unlit: dark, so inside its housing it does not read as a white light that is on.
const OFF = new THREE.Color('#4a5368')
const GREEN = new THREE.Color('#2ecf7a')
const AMBER = new THREE.Color('#ffab2e')
// Lighter than the brand blue, so it stands out on blue trim as well.
const BLUE = new THREE.Color('#86ccff')
const RED = new THREE.Color('#ef4b4b')
// A charger's LED sits on a white cabinet without a housing, so it takes a deeper blue to read as lit.
const CHARGING = new THREE.Color('#4b97ff')
// A dark housing behind each dock lamp, so any lamp colour reads on any wall or trim.
const HOUSING = new THREE.Color('#1f2636')
const tmp = new THREE.Color()
const m = new THREE.Matrix4()
const behind = new THREE.Matrix4().makeTranslation(0, 0, -0.025)

/**
 * Small beacons that mirror live status: one over every dock door, one on
 * every forklift charger. Blue and amber ones breathe; green and red hold steady.
 */
export function StatusLights() {
  const docks = useRef<THREE.InstancedMesh>(null)
  const chargers = useRef<THREE.InstancedMesh>(null)
  const housings = useRef<THREE.InstancedMesh>(null)
  const lampGeo = useMemo(() => new THREE.BoxGeometry(0.62, 0.2, 0.1), [])
  const housingGeo = useMemo(() => new THREE.BoxGeometry(0.78, 0.34, 0.08), [])
  const housingMat = useMemo(() => new THREE.MeshBasicMaterial({ color: HOUSING }), [])
  const ledGeo = useMemo(() => new THREE.PlaneGeometry(0.5, 0.075), [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), [])

  useEffect(() => {
    const d = docks.current
    const c = chargers.current
    const h = housings.current
    if (!d || !c || !h) return
    world.docks.forEach((dock, i) => {
      // beside the door, just proud of whichever wall the door is in
      const lift = LAYOUTS[dock.siteId].platform?.h ?? 0
      if (dock.heading === 0) m.makeTranslation(dock.doorX + 0.95, 4.0 + lift, dock.doorZ + 0.07)
      else m.makeRotationY(Math.PI / 2).setPosition(dock.doorX + 0.07, 4.0, dock.doorZ - 0.95)
      d.setMatrixAt(i, m)
      d.setColorAt(i, OFF)
      h.setMatrixAt(i, m.multiply(behind))
    })
    world.chargers.forEach((ch, i) => {
      c.setMatrixAt(i, m.makeTranslation(ch.x, 1.2 + groundY(ch.siteId, ch.x, ch.z), ch.z + 0.304))
      c.setColorAt(i, OFF)
    })
    d.instanceMatrix.needsUpdate = true
    c.instanceMatrix.needsUpdate = true
    h.instanceMatrix.needsUpdate = true
  }, [])

  useFrame(({ clock }) => {
    const d = docks.current
    const c = chargers.current
    if (!d || !c) return
    // Amber and blue breathe between half and full colour, so they never pass for an unlit lamp;
    // with less motion they hold at full colour.
    const breathe = 0.75 + 0.25 * swing(clock.elapsedTime, 3.2, 0, 1)
    world.docks.forEach((dock, i) => {
      const s = dockStatus(dock)
      if (s.tone === 'green') tmp.copy(GREEN)
      else if (s.tone === 'amber') tmp.copy(OFF).lerp(AMBER, breathe)
      else if (s.tone === 'blue') tmp.copy(OFF).lerp(BLUE, breathe)
      else if (s.tone === 'red') tmp.copy(RED)
      else tmp.copy(OFF)
      d.setColorAt(i, tmp)
    })
    world.chargers.forEach((ch, i) => {
      const s = chargerStatus(ch)
      if (s.tone === 'green') tmp.copy(GREEN)
      else if (s.tone === 'blue') tmp.copy(OFF).lerp(CHARGING, breathe)
      else tmp.copy(OFF)
      c.setColorAt(i, tmp)
    })
    if (d.instanceColor) d.instanceColor.needsUpdate = true
    if (c.instanceColor) c.instanceColor.needsUpdate = true
  })

  return (
    <>
      <instancedMesh ref={housings} args={[housingGeo, housingMat, world.docks.length]} frustumCulled={false} />
      <instancedMesh ref={docks} args={[lampGeo, mat, world.docks.length]} frustumCulled={false} />
      <instancedMesh ref={chargers} args={[ledGeo, mat, world.chargers.length]} frustumCulled={false} />
    </>
  )
}
