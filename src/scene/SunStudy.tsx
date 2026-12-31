import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { domain } from '../domain'
import { t } from '../i18n'
import { fmtNum } from '../i18n/format'
import { countAt, runSun, setTrial, settleTrial, useSun } from '../store/sunStudy'
import { useLang, useStore } from '../store/useStore'
import { blockOf, type SunMap } from '../twin/sunlight'
import { cam, groundAt, landAt } from './camera'
import { pointCursor, syncCursor } from './interaction'
import { SceneHtml } from './SceneHtml'
import { MOST_TAKEN, hoursColor, takenColor } from './sunColors'

/** What a look at the sun adds to the scene: the point its hours are counted at, a building tried out, and the hours of sun on the ground. */
export function SunStudy() {
  const on = useStore((s) => s.sunStudy)
  return on ? <Study /> : null
}

function Study() {
  useFrame((_, dt) => runSun(Math.min(dt, 0.1)))
  return (
    <>
      <Catch />
      <Hours />
      <Point />
      <Trial />
    </>
  )
}

/** Stands before everything while the sun is looked at: a click puts the point there, on the ground or on a roof, and picks nothing. */
function Catch() {
  const object = useMemo(() => {
    const catcher = new THREE.Object3D()
    catcher.raycast = ({ ray }, hits) => {
      const { origin, direction } = ray
      const { trial } = useSun.getState()
      const found = domain().sun?.meet(origin.toArray(), direction.toArray(), trial ? [blockOf(trial, domain().land?.())] : [])
      const land = domain().land?.()
      const ground = land ? land.cast(origin.toArray(), direction.toArray()) : direction.y < 0 ? -origin.y / direction.y : null
      const t = found?.t ?? ground
      if (t === null) return
      // A wall is no place to stand on: what is meant is its foot.
      const point = ray.at(t, new THREE.Vector3())
      if (found && !found.roof) {
        point.addScaledVector(direction, -0.4 / Math.hypot(direction.x, direction.z))
        point.setY(landAt(point.x, point.z))
      }
      hits.push({ distance: 0.01, point, object: catcher })
    }
    return catcher
  }, [])
  const put = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return
    e.stopPropagation()
    countAt([e.point.x, e.point.y, e.point.z])
  }
  // Nothing behind it lights up either, as nothing there can be picked now.
  const stop = (e: ThreeEvent<PointerEvent>) => e.stopPropagation()
  return <primitive object={object} onClick={put} onPointerOver={stop} onPointerMove={stop} />
}

const pin = new THREE.MeshBasicMaterial({ color: '#2f5cea', depthTest: false, transparent: true })
const halo = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true })

function Point() {
  useLang()
  const point = useSun((s) => s.point)
  const ref = useRef<THREE.Group>(null)
  // As large on the screen at any distance.
  useFrame(() => ref.current?.scale.setScalar(6.5 / (cam.zoom * cam.scale)))
  if (!point) return null
  return (
    <group ref={ref} position={point}>
      <mesh rotation-x={-Math.PI / 2} material={halo} renderOrder={5} raycast={() => {}}>
        <circleGeometry args={[1.35, 32]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} material={pin} renderOrder={6} raycast={() => {}}>
        <circleGeometry args={[0.9, 32]} />
      </mesh>
    </group>
  )
}

const volume = new THREE.MeshLambertMaterial({ color: '#7da0ff', transparent: true, opacity: 0.9 })
const edges = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 })
const [box, frame] = [new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))]

/** The building that is tried out: moved by hand over the ground. */
function Trial() {
  useLang()
  const trial = useSun((s) => s.trial)
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(({ camera }) => void (view.camera = camera))
  useEffect(() => {
    // It lies behind what catches clicks, so whether the pointer is on it is asked of itself.
    let grip: { x: number; z: number } | null = null
    const canvas = document.querySelector('canvas')
    if (!canvas) return
    const down = (e: PointerEvent) => {
      const now = useSun.getState().trial
      if (!now || !mesh.current || e.button !== 0 || e.shiftKey || !under(e, canvas, mesh.current)) return
      const at = groundAt(e.clientX, e.clientY)
      grip = { x: now.x - at.x, z: now.z - at.z }
      cam.held = true
      syncCursor()
    }
    const move = (e: PointerEvent) => {
      const now = useSun.getState().trial
      if (!grip && !cam.dragging && e.target === canvas) pointCursor(!!now && !!mesh.current && under(e, canvas, mesh.current))
      if (!grip || !now) return
      const at = groundAt(e.clientX, e.clientY)
      setTrial({ ...now, x: at.x + grip.x, z: at.z + grip.z })
      cam.dragEndedAt = performance.now()
    }
    const up = () => {
      if (!grip) return
      grip = null
      cam.held = false
      syncCursor()
      settleTrial()
    }
    canvas.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      up()
      canvas.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])
  if (!trial) return null
  const { x, z, width, depth, height, turn } = trial
  const ground = landAt(x, z)
  // On a slope it goes down to the lowest ground it stands on.
  const sunk = ground - Math.min(ground, ...blockOf(trial).outline.map((p) => landAt(...p)))
  return (
    <group position={[x, ground, z]}>
      <group position-y={-sunk} rotation-y={(turn * Math.PI) / 180} scale={[width, height + sunk, depth]}>
        <mesh ref={mesh} geometry={box} material={volume} castShadow receiveShadow />
        <lineSegments geometry={frame} material={edges} raycast={() => {}} />
      </group>
      <group position-y={height}>
        <SceneHtml zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
          <div className="world-pill world-pill--on">
            <b>{t('New building')}</b>
            <span>{t('{n} m', { n: fmtNum(height, 0) })}</span>
          </div>
        </SceneHtml>
      </group>
    </group>
  )
}

const caster = new THREE.Raycaster()
const at = new THREE.Vector2()
/** Whether a pointer is on a mesh, whatever lies before it. */
function under(e: PointerEvent, canvas: HTMLCanvasElement, mesh: THREE.Mesh) {
  const camera = view.camera
  if (!camera) return false
  const r = canvas.getBoundingClientRect()
  caster.setFromCamera(at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
  return caster.intersectObject(mesh, false).length > 0
}
/** The lens there is, for what asks outside React. */
const view: { camera: THREE.Camera | null } = { camera: null }

/** The hours of sun as a picture laid on the ground. */
function Hours() {
  const map = useSun((s) => s.map)
  const drawn = useSun((s) => s.drawn)
  const trying = useSun((s) => s.trial !== null)
  const made = useMemo(() => {
    if (!map) return null
    const texture = new THREE.DataTexture(new Uint8Array(map.size * map.size * 4), map.size, map.size)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.magFilter = texture.minFilter = THREE.LinearFilter
    texture.flipY = false
    return { texture, material: new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }) }
  }, [map])
  useEffect(() => () => (made?.texture.dispose(), made?.material.dispose()), [made])
  useEffect(() => {
    if (!map || !made) return
    const data = made.texture.image.data as Uint8Array
    const most = Math.max(...[0, ...map.hours].filter((h) => !Number.isNaN(h)), 1)
    const half = (map.size - 1) / 2
    for (let i = 0; i < map.hours.length; i++) {
      // It ends softly: past its edge nothing has been looked at.
      const edge = Math.min(1, (1 - Math.max(Math.abs((i % map.size) - half), Math.abs(Math.floor(i / map.size) - half)) / half) * 7)
      const hours = map.hours[i]
      const known = !Number.isNaN(hours)
      const [r, g, b] = trying ? takenColor(map.taken[i] / MOST_TAKEN) : hoursColor(hours / most)
      // Nothing taken, nothing drawn.
      data.set([r, g, b, !known ? 0 : (trying ? (map.taken[i] > 0.04 ? 215 : 0) : 205) * edge], i * 4)
    }
    made.texture.needsUpdate = true
  }, [map, made, drawn, trying])
  const lying = useMemo(() => map && lyingOf(map), [map])
  useEffect(() => () => lying?.dispose(), [lying])
  if (!map || !made || !lying) return null
  return (
    // Over the slabs a model lays on the ground, half a metre at most, under the one of what is picked.
    <mesh position={[map.middle[0], 0.55, map.middle[1]]} geometry={lying} material={made.material} renderOrder={2} raycast={() => {}} />
  )
}

/** The square of ground a map is of, as that lies. */
function lyingOf({ middle: [x, z], size, cell }: SunMap) {
  const side = size * cell
  const parts = domain().land?.() ? 96 : 1
  const geometry = new THREE.PlaneGeometry(side, side, parts, parts).rotateX(-Math.PI / 2)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    position.setY(i, landAt(x + position.getX(i), z + position.getZ(i)))
    // The first row of the map is the furthest: the picture is not turned over for it.
    uv.setY(i, 1 - uv.getY(i))
  }
  return geometry
}
