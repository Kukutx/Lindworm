import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Pose } from '../domain'
import { SceneHtml } from './SceneHtml'

function bracketGeometry(w: number, h: number, d: number) {
  const p: number[] = []
  // Longer round what is large, or they would be specks at the corners of a field.
  const long = Math.max(0.9, Math.max(w, d) * 0.06)
  const lx = Math.min(long, w * 0.24)
  const ly = Math.min(long, h * 0.24)
  const lz = Math.min(long, d * 0.24)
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

/** Along an outline on the ground, at its foot and at its top. */
function outlineGeometry(outline: Outline, h: number) {
  const p: number[] = []
  outline.forEach(([x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length]
    for (const y of [-h / 2, h / 2]) p.push(x, y, z, nx, y, nz)
  })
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

/** A box `grow` larger than the frame on every side but its foot, so it never meets the thing inside. */
function shellGeometry(w: number, h: number, d: number, grow: number) {
  return new THREE.BoxGeometry(w + grow * 2, h + grow, d + grow * 2).translate(0, grow / 2, 0)
}

const cornerMat = new THREE.LineBasicMaterial({ color: '#4d7dff', transparent: true, opacity: 0.95 })
const edgeMat = new THREE.LineBasicMaterial({ color: '#7fa2ff', transparent: true, opacity: 0.28 })
// A pick seen through what hides it: the shell's faces are drawn only where something stands in front of
// them (the depth test reversed), and mark those pixels in the stencil; its outline, a little inside it, is
// drawn on the marked pixels alone. So nothing crosses the pick where it is in plain view, back edges included.
const hiddenFill = new THREE.MeshBasicMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
})
const hiddenEdge = new THREE.LineBasicMaterial({
  color: '#4d7dff',
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  depthTest: false,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
})
const FILL_GROW = 0.12
const EDGE_GROW = 0.08
const at: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }

export type Outline = readonly (readonly [number, number])[]
export type Size = readonly [w: number, h: number, d: number]

/**
 * Corner brackets round something in the scene and a pill naming it above:
 * how a hover or a pick is shown, in the yard and inside a hall. `place` puts
 * it where the thing stands, every frame, and says false while it is not there.
 * With `through`, the part of it that something else hides shows through that
 * as a faint shape: for what can go out of sight, such as a forklift among racks.
 * `outline` is drawn in place of the box, for what has a shape of its own on the ground.
 * `lift` raises the pill further, over something that stands above the thing.
 */
export function Marker({
  place,
  size,
  outline,
  text,
  selected,
  through = false,
  lift = 0,
}: {
  place: (out: Pose) => boolean
  size: Size
  outline?: Outline
  text: readonly [string, string] | null
  selected: boolean
  through?: boolean
  lift?: number
}) {
  const box = useRef<THREE.Group>(null)
  const anchor = useRef<THREE.Group>(null)
  const [w, h, d] = size
  const corners = useMemo(() => (outline ? outlineGeometry(outline, h) : bracketGeometry(w, h, d)), [outline, w, h, d])
  const edges = useMemo(() => edgeGeometry(w, h, d), [w, h, d])
  const shell = useMemo(() => (through ? shellGeometry(w, h, d, FILL_GROW) : null), [through, w, h, d])
  const shellEdges = useMemo(() => {
    if (!through) return null
    const inner = shellGeometry(w, h, d, EDGE_GROW)
    const lines = new THREE.EdgesGeometry(inner)
    inner.dispose()
    return lines
  }, [through, w, h, d])
  useEffect(() => () => (corners.dispose(), edges.dispose()), [corners, edges])
  useEffect(() => () => (shell?.dispose(), shellEdges?.dispose()), [shell, shellEdges])

  useFrame(() => {
    if (!box.current || !anchor.current) return
    const ok = place(at)
    box.current.visible = anchor.current.visible = ok
    if (!ok) return
    box.current.position.set(at.x, at.y + h / 2 + 0.03, at.z)
    box.current.rotation.y = at.heading
    anchor.current.position.set(at.x, at.y + h + 0.25 + lift, at.z)
  })

  return (
    <>
      <group ref={box}>
        <lineSegments geometry={corners} material={cornerMat} />
        <lineSegments geometry={edges} material={edgeMat} />
        {shell && shellEdges && (
          <>
            {/* the faces first: they mark where the outline may go */}
            <mesh geometry={shell} material={hiddenFill} renderOrder={1} />
            <lineSegments geometry={shellEdges} material={hiddenEdge} renderOrder={2} />
          </>
        )}
      </group>
      <group ref={anchor}>
        {text && (
          <SceneHtml zIndexRange={[selected ? 30 : 40, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`world-pill ${selected ? 'world-pill--on' : ''}`}>
              <b>{text[0]}</b>
              <span>{text[1]}</span>
            </div>
          </SceneHtml>
        )}
      </group>
    </>
  )
}
