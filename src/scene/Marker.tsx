import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Pose } from '../sim/view'

function bracketGeometry(w: number, h: number, d: number) {
  const p: number[] = []
  const lx = Math.min(0.9, w * 0.24)
  const ly = Math.min(0.9, h * 0.24)
  const lz = Math.min(0.9, d * 0.24)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [x, y, z] = [(sx * w) / 2, (sy * h) / 2, (sz * d) / 2]
        p.push(x, y, z, x - sx * lx, y, z, x, y, z, x, y - sy * ly, z, x, y, z, x, y, z - sz * lz)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  return g
}

function edgeGeometry(w: number, h: number, d: number) {
  const box = new THREE.BoxGeometry(w, h, d)
  const edges = new THREE.EdgesGeometry(box)
  box.dispose()
  return edges
}

const cornerMat = new THREE.LineBasicMaterial({ color: '#4d7dff', transparent: true, opacity: 0.95 })
const edgeMat = new THREE.LineBasicMaterial({ color: '#7fa2ff', transparent: true, opacity: 0.28 })
const at: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }

export type Size = readonly [w: number, h: number, d: number]

/**
 * Corner brackets round something in the scene and a pill naming it above:
 * how a hover or a pick is shown, in the yard and inside a hall. `place` puts
 * it where the thing stands, every frame, and says false while it is not there.
 */
export function Marker({ place, size, text, selected }: { place: (out: Pose) => boolean; size: Size; text: readonly [string, string] | null; selected: boolean }) {
  const box = useRef<THREE.Group>(null)
  const anchor = useRef<THREE.Group>(null)
  const [w, h, d] = size
  const corners = useMemo(() => bracketGeometry(w, h, d), [w, h, d])
  const edges = useMemo(() => edgeGeometry(w, h, d), [w, h, d])
  useEffect(() => () => (corners.dispose(), edges.dispose()), [corners, edges])

  useFrame(() => {
    if (!box.current || !anchor.current) return
    const ok = place(at)
    box.current.visible = anchor.current.visible = ok
    if (!ok) return
    box.current.position.set(at.x, at.y + h / 2 + 0.03, at.z)
    box.current.rotation.y = at.heading
    anchor.current.position.set(at.x, at.y + h + 0.25, at.z)
  })

  return (
    <>
      <group ref={box}>
        <lineSegments geometry={corners} material={cornerMat} />
        <lineSegments geometry={edges} material={edgeMat} />
      </group>
      <group ref={anchor}>
        {text && (
          <Html zIndexRange={[selected ? 30 : 40, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`world-pill ${selected ? 'world-pill--on' : ''}`}>
              <b>{text[0]}</b>
              <span>{text[1]}</span>
            </div>
          </Html>
        )}
      </group>
    </>
  )
}
