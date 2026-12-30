import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { runBusy, useBusyView } from '../store/busy'
import { useStore } from '../store/useStore'
import { busyColor } from './busyColors'
import { SceneHtml } from './SceneHtml'

/** Metres above the ground that was driven on: over what a domain paints on it and the slabs a model lays there, half a metre at most. */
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
    const { ground, values, most } = view
    const { across, down } = ground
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
    const strips = ground.strips(values)
    const [position, uv, index] = [new Float32Array(strips.length * 12), new Float32Array(strips.length * 8), new Uint32Array(strips.length * 6)]
    strips.forEach(({ row, from, to, y }, i) => {
      const [x0, x1, z0, z1] = [from, to, row, row + 1]
      const corners = [x0, z0, x0, z1, x1, z1, x1, z0]
      for (let k = 0; k < 4; k++) {
        const [x, z] = [corners[k * 2], corners[k * 2 + 1]]
        position.set([ground.area.x0 + x * ground.cell, y + LIFT, ground.area.z0 + z * ground.cell], (i * 4 + k) * 3)
        uv.set([x / across, z / down], (i * 4 + k) * 2)
      }
      index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6)
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geometry.setIndex(new THREE.BufferAttribute(index, 1))
    return { texture, geometry, material: new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, side: THREE.DoubleSide, toneMapped: false }) }
  }, [view, theme])
  useEffect(() => () => (made?.texture.dispose(), made?.material.dispose(), made?.geometry.dispose()), [made])
  if (!view || !made) return null
  const { ground, tops } = view
  return (
    <>
      <mesh geometry={made.geometry} material={made.material} renderOrder={2} raycast={() => {}} />
      {/* Under the plates of the places, whose words they would cover. */}
      {tops.map((p, i) => (
        <SceneHtml key={i} position={[p.x, ground.heightAt(p) + LIFT, p.z]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="world-pill world-pill--on" aria-hidden>
            <b>{i + 1}</b>
          </div>
        </SceneHtml>
      ))}
    </>
  )
}
