import { Html } from '@react-three/drei'
import { addAfterEffect, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { reducedMotion, swing } from '../app/motion'
import { usePhone } from '../hooks/usePhone'
import { SITES, SITE_ORDER } from '../data/sites'
import { t } from '../i18n'
import { labelOf, poseOf, siteStats, type Pose } from '../sim/view'
import { findDock, findTruck } from '../sim/world'
import { useStore, useTick } from '../store/useStore'
import type { EntityRef, PathLeg } from '../types'
import { cam } from './camera'
import { declutter, type Box } from './declutter'
import { glowTexture } from './materials'
import { pinGeo } from './models'

const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
const same = (a: EntityRef | null, b: EntityRef | null) => a?.kind === b?.kind && a?.id === b?.id

/* ---------------------------------------------------------------- */
/*  Corner brackets + floating pill                                   */
/* ---------------------------------------------------------------- */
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

const cornerMat = new THREE.LineBasicMaterial({ color: '#4d7dff', transparent: true, opacity: 0.95 })
const edgeMat = new THREE.LineBasicMaterial({ color: '#7fa2ff', transparent: true, opacity: 0.28 })

function Highlight({ target, selected }: { target: EntityRef; selected: boolean }) {
  useTick()
  const box = useRef<THREE.Group>(null)
  const anchor = useRef<THREE.Group>(null)
  const size = useMemo(() => (poseOf(target, pose) ? [pose.w, pose.h, pose.d] : [1, 1, 1]), [target])
  const corners = useMemo(() => bracketGeometry(size[0], size[1], size[2]), [size])
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])), [size])
  useEffect(() => () => (corners.dispose(), edges.dispose()), [corners, edges])

  useFrame(() => {
    if (!box.current || !anchor.current) return
    const ok = poseOf(target, pose)
    box.current.visible = anchor.current.visible = ok
    if (!ok) return
    box.current.position.set(pose.x, pose.y + pose.h / 2 + 0.03, pose.z)
    box.current.rotation.y = pose.heading
    anchor.current.position.set(pose.x, pose.y + pose.h + 0.25, pose.z)
  })

  const text = labelOf(target)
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

/* ---------------------------------------------------------------- */
/*  Dock glow                                                         */
/* ---------------------------------------------------------------- */
function DockGlow({ id }: { id: string }) {
  const ref = useRef<THREE.Mesh>(null)
  const dock = findDock(id)
  useFrame(({ clock }) => {
    if (ref.current) (ref.current.material as THREE.MeshBasicMaterial).opacity = 0.75 + swing(clock.elapsedTime, 2.2) * 0.2
  })
  if (!dock) return null
  return (
    <group position={[dock.x, 0.06, dock.z]} rotation-y={dock.heading}>
      <mesh ref={ref} position-z={0.2} rotation-x={-Math.PI / 2} renderOrder={3}>
        <planeGeometry args={[8.5, 15]} />
        <meshBasicMaterial map={glowTexture()} transparent depthWrite={false} />
      </mesh>
    </group>
  )
}

/* ---------------------------------------------------------------- */
/*  Route of a moving truck                                           */
/* ---------------------------------------------------------------- */
const routeMat = new THREE.MeshBasicMaterial({ color: '#2f5cea', side: THREE.DoubleSide })
const dotMat = new THREE.MeshBasicMaterial({ color: '#2f5cea' })
const chevMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })
const ringMat = new THREE.MeshBasicMaterial({ color: '#2f5cea', transparent: true, opacity: 0.9, depthWrite: false })
const pinMat = new THREE.MeshStandardMaterial({ color: '#2f6bf6', roughness: 0.45 })
const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
const dotGeo = new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2)
const eyeGeo = new THREE.CircleGeometry(0.19, 24)
const chevGeo = (() => {
  const s = new THREE.Shape()
  s.moveTo(-0.26, -0.2)
  s.lineTo(0, 0.06)
  s.lineTo(0.26, -0.2)
  s.lineTo(0.26, -0.06)
  s.lineTo(0, 0.2)
  s.lineTo(-0.26, -0.06)
  s.closePath()
  // shape is drawn pointing +y; lay it flat pointing +z
  return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2)
})()

const DOT_RUN = 12
const WIDTH = 0.95

function buildRoute(legs: PathLeg[], toDock: boolean) {
  const pts: number[] = []
  for (const leg of legs) for (let i = 0; i < leg.pts.length; i += 2) pts.push(leg.pts[i], leg.pts[i + 1])
  const n = pts.length / 2
  const cum = new Float32Array(n)
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1])
  const total = cum[n - 1]
  const solidEnd = toDock ? total - DOT_RUN : total

  const at = (d: number) => {
    let i = 1
    while (i < n - 1 && cum[i] < d) i++
    const seg = cum[i] - cum[i - 1] || 1
    const t = (d - cum[i - 1]) / seg
    const dx = (pts[i * 2] - pts[i * 2 - 2]) / seg
    const dz = (pts[i * 2 + 1] - pts[i * 2 - 1]) / seg
    return { x: pts[i * 2 - 2] + dx * seg * t, z: pts[i * 2 - 1] + dz * seg * t, dx, dz }
  }

  // ribbon sampled at a fixed step so draw-range trimming is uniform
  const step = 0.6
  const count = Math.max(2, Math.floor(solidEnd / step))
  const pos = new Float32Array(count * 6)
  for (let i = 0; i < count; i++) {
    const s = at(i * step)
    pos.set([s.x - s.dz * (WIDTH / 2), 0, s.z + s.dx * (WIDTH / 2), s.x + s.dz * (WIDTH / 2), 0, s.z - s.dx * (WIDTH / 2)], i * 6)
  }
  const idx: number[] = []
  for (let i = 0; i < count - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const ribbon = new THREE.BufferGeometry()
  ribbon.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  ribbon.setIndex(idx)

  const chevrons: { d: number; x: number; z: number; ry: number }[] = []
  for (let d = 4; d < solidEnd - 1; d += 5.5) {
    const s = at(d)
    chevrons.push({ d, x: s.x, z: s.z, ry: Math.atan2(s.dx, s.dz) })
  }
  const dots: { d: number; x: number; z: number }[] = []
  if (toDock) {
    for (let d = solidEnd + 0.9; d < total - 1.2; d += 1.55) {
      const s = at(d)
      dots.push({ d, x: s.x, z: s.z })
    }
  }
  return { ribbon, step, count, total, chevrons, dots, end: at(total) }
}

function Route({ truckId }: { truckId: string }) {
  useTick()
  const truck = findTruck(truckId)
  const legs = truck && truck.phase !== 'working' ? truck.legs : null
  const toDock = !!truck && truck.phase !== 'departing'
  const route = useMemo(() => (legs && legs.length ? buildRoute(legs, toDock) : null), [legs, toDock])
  useEffect(() => () => route?.ribbon.dispose(), [route])

  const chev = useRef<THREE.InstancedMesh>(null)
  const dots = useRef<THREE.InstancedMesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const pin = useRef<THREE.Group>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const v = useMemo(() => new THREE.Vector3(), [])
  const sc = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ clock }) => {
    const t = findTruck(truckId)
    if (!route || !t || !t.legs.length) return
    let travelled = t.s
    for (let i = 0; i < t.leg; i++) travelled += t.legs[i].length
    const from = travelled + 3.2
    const first = Math.min(route.count - 1, Math.max(0, Math.ceil(from / route.step)))
    route.ribbon.setDrawRange(first * 6, Math.max(0, (route.count - 1 - first) * 6))
    if (chev.current) {
      route.chevrons.forEach((c, i) => {
        const on = c.d > from + 0.8 ? 1 : 0
        m.compose(v.set(c.x, 0.012, c.z), q.setFromAxisAngle(up, c.ry), sc.set(on, on, on))
        chev.current!.setMatrixAt(i, m)
      })
      chev.current.instanceMatrix.needsUpdate = true
    }
    if (dots.current) {
      route.dots.forEach((d, i) => {
        const on = d.d > from ? 1 : 0
        m.compose(v.set(d.x, 0, d.z), q.identity(), sc.set(on, on, on))
        dots.current!.setMatrixAt(i, m)
      })
      dots.current.instanceMatrix.needsUpdate = true
    }
    // The ring spreads out and fades, again and again; with less motion it stays put, part-way out.
    const pulse = reducedMotion() ? 0.4 : (clock.elapsedTime * 0.8) % 1
    if (ring.current) {
      ring.current.scale.setScalar(0.9 + pulse * 0.9)
      ringMat.opacity = 0.85 * (1 - pulse)
    }
    if (pin.current) {
      pin.current.rotation.y = cam.az
      pin.current.position.y = 0.5 + swing(clock.elapsedTime, 1.6) * 0.14
    }
  })

  if (!route) return null
  return (
    <group position-y={0.075} renderOrder={4}>
      <mesh geometry={route.ribbon} material={routeMat} frustumCulled={false} />
      {route.chevrons.length > 0 && <instancedMesh ref={chev} args={[chevGeo, chevMat, route.chevrons.length]} frustumCulled={false} />}
      {route.dots.length > 0 && <instancedMesh ref={dots} args={[dotGeo, dotMat, route.dots.length]} frustumCulled={false} />}
      {toDock && (
        <group position={[route.end.x, 0, route.end.z]}>
          <mesh rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.62, 28]} />
            <meshBasicMaterial color="#2f5cea" />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
            <circleGeometry args={[0.3, 24]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh ref={ring} rotation-x={-Math.PI / 2} material={ringMat}>
            <ringGeometry args={[0.95, 1.12, 40]} />
          </mesh>
          <group ref={pin} scale={1.35}>
            <mesh geometry={pinGeo()} material={pinMat} />
            <mesh geometry={eyeGeo} material={eyeMat} position={[0, 1.05, 0.236]} />
            <mesh geometry={eyeGeo} material={eyeMat} position={[0, 1.05, -0.236]} rotation-y={Math.PI} />
          </group>
        </group>
      )}
    </group>
  )
}

/* ---------------------------------------------------------------- */
/*  Site name plates when zoomed out                                  */
/* ---------------------------------------------------------------- */
/** The z-index range of the site plates' Html, highest first. */
const PLATE_LAYERS: [number, number] = [20, 0]

/**
 * Sites drawn close together on a short window would cover each other's plates: lifts the farther ones clear.
 * Each is measured where it sits, less the lift it already has; one not shown (behind the camera) is left out.
 */
function liftPlates(plates: Map<string, HTMLElement>) {
  const shown: HTMLElement[] = []
  const boxes: Box[] = []
  for (const el of plates.values()) {
    const r = el.getBoundingClientRect()
    if (!r.width) {
      setLift(el, 0)
      continue
    }
    const lift = Number(el.dataset.lift ?? 0)
    shown.push(el)
    boxes.push({ left: r.left, right: r.right, top: r.top + lift, bottom: r.bottom + lift })
  }
  declutter(boxes).forEach((lift, i) => setLift(shown[i], lift))
  // The lower plates stay put and are drawn over the lines of those lifted above them.
  boxes
    .map((_, i) => i)
    .sort((a, b) => boxes[b].bottom - boxes[a].bottom)
    .forEach((i, rank) => {
      const wrap = shown[i].closest<HTMLElement>('.site-plate')
      const z = String(PLATE_LAYERS[0] - rank)
      if (wrap && wrap.style.zIndex !== z) wrap.style.zIndex = z
    })
}

function setLift(el: HTMLElement, lift: number) {
  const px = String(Math.round(lift))
  if (el.dataset.lift === px) return
  el.dataset.lift = px
  el.style.setProperty('--lift', `${px}px`)
}

function SiteLabels() {
  useTick()
  // 0 = hidden (close in), 1 = name pill, 2 = live status card (network view)
  const [mode, setMode] = useState(0)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const goToSite = useStore((s) => s.goToSite)
  const plates = useRef(new Map<string, HTMLElement>())
  const phone = usePhone()
  useFrame(() => {
    // A phone has the network's figures in its sheet, and no room for five cards over the map: names only.
    const want = cam.zoom < 6.2 && !phone ? 2 : cam.zoom < 10.5 ? 1 : 0
    if (want !== mode) setMode(want)
  })
  // After each frame is drawn, when every plate's Html has been placed for it.
  useEffect(() => addAfterEffect(() => liftPlates(plates.current)), [])
  const plate = (id: string) => (el: HTMLElement | null) => {
    if (el) plates.current.set(id, el)
    else plates.current.delete(id)
  }
  if (!mode) return null
  return (
    <>
      {SITE_ORDER.map((id) => {
        const s = SITES[id]
        const on = !overview && id === active
        const stats = mode === 2 ? siteStats(id) : null
        return (
          <Html key={id} position={[s.origin[0] + s.labelAt[0], s.labelAt[1], s.origin[1] + s.labelAt[2]]} zIndexRange={PLATE_LAYERS} wrapperClass="site-plate">
            {stats ? (
              <button ref={plate(id)} className="site-card" onClick={() => goToSite(id)}>
                <span className="site-card__head">
                  <i style={{ background: s.accent }}>{id}</i>
                  <b>{s.name}</b>
                </span>
                <span className="site-card__bar">
                  <span style={{ width: `${stats.pct}%` }} />
                </span>
                <span className="site-card__meta">
                  <span>{t('{pct}% full', { pct: stats.pct })}</span>
                  <span>{t('{a}/{b} docked', { a: stats.docked, b: stats.docks.length })}</span>
                  {stats.onTheWay > 0 && <em>{t('{n} inbound', { n: stats.onTheWay })}</em>}
                </span>
              </button>
            ) : (
              <button ref={plate(id)} className={`world-pill world-pill--site ${on ? 'world-pill--on' : ''}`} onClick={() => goToSite(id)}>
                <b>{id}</b>
                <span>{s.name}</span>
              </button>
            )}
          </Html>
        )
      })}
    </>
  )
}

/** Everything drawn on top of the world in response to hover and selection. */
export function Overlays() {
  const selection = useStore((s) => s.selection)
  const hover = useStore((s) => s.hover)
  const showHover = hover && !same(hover, selection) && hover.kind !== 'site'
  const dock = selection?.kind === 'dock' ? selection.id : hover?.kind === 'dock' ? hover.id : null
  return (
    <>
      {selection && <Highlight key={`s:${selection.kind}:${selection.id}`} target={selection} selected />}
      {hover && showHover && <Highlight key={`h:${hover.kind}:${hover.id}`} target={hover} selected={false} />}
      {hover?.kind === 'site' && <SiteHover id={hover.id} />}
      {dock && <DockGlow key={dock} id={dock} />}
      {selection?.kind === 'truck' && <Route key={selection.id} truckId={selection.id} />}
      <SiteLabels />
    </>
  )
}

/** Hovering a building shows its name plate and a loose frame around it. */
function SiteHover({ id }: { id: string }) {
  const target = useMemo<EntityRef>(() => ({ kind: 'site', id }), [id])
  const zoomedOut = cam.zoom < 10.5
  if (zoomedOut) return null
  return <Highlight target={target} selected={false} />
}
