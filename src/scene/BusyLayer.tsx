import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { runBusy, useBusyView } from '../store/busy'
import { useStore } from '../store/useStore'
import { busyColor } from './busyColors'
import { SceneHtml } from './SceneHtml'

/** Metres above the ground: over what a domain paints on it and the slabs a model lays there, half a metre at most. */
const LIFT = 0.55

/** What a look at where it has been busy adds to the scene: its picture on the ground, and the busiest spots by number. */
export function BusyLayer() {
  const on = useStore((s) => s.busy)
  return on ? <Layer /> : null
}

function Layer() {
  useFrame((_, dt) => runBusy(dt))
  const view = useBusyView()
  const theme = useStore((s) => s.theme)
  const made = useMemo(() => {
    if (!view) return null
    const { ground: { across, down }, values, most } = view
    const data = new Uint8Array(across * down * 4)
    for (let i = 0; most && i < values.length; i++) {
      // The edges fade over the squares beside them: how much of what is around a square something came by, and the most of it.
      let [cover, value] = [0, 0]
      const [row, column] = [Math.floor(i / across), i % across]
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const [z, x] = [row + dz, column + dx]
          const v = z < 0 || x < 0 || z >= down || x >= across ? 0 : values[z * across + x]
          if (!v) continue
          cover += (dz ? 1 : 2) * (dx ? 1 : 2)
          if (v > value) value = v
        }
      if (!cover) continue
      // Seldom and often are told apart by the root: a square crossed once is seen beside one crossed a hundred times.
      const k = Math.sqrt(Math.min(1, (values[i] || value) / most))
      const [r, g, b] = busyColor(k, theme)
      data.set([r, g, b, ((120 + 110 * k) * cover) / 16], i * 4)
    }
    const texture = new THREE.DataTexture(data, across, down)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.magFilter = texture.minFilter = THREE.LinearFilter
    texture.needsUpdate = true
    return { texture, material: new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, side: THREE.DoubleSide, toneMapped: false }) }
  }, [view, theme])
  useEffect(() => () => (made?.texture.dispose(), made?.material.dispose()), [made])
  if (!view || !made) return null
  const { ground, tops } = view
  const [w, d] = [ground.across * ground.cell, ground.down * ground.cell]
  return (
    <>
      <mesh position={[ground.area.x0 + w / 2, LIFT, ground.area.z0 + d / 2]} rotation-x={-Math.PI / 2} scale-y={-1} material={made.material} renderOrder={2} raycast={() => {}}>
        <planeGeometry args={[w, d]} />
      </mesh>
      {/* Under the plates of the places, whose words they would cover. */}
      {tops.map((p, i) => (
        <SceneHtml key={i} position={[p.x, LIFT, p.z]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="world-pill world-pill--on" aria-hidden>
            <b>{i + 1}</b>
          </div>
        </SceneHtml>
      ))}
    </>
  )
}
