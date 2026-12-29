import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { CircleGeometry, DoubleSide, MeshBasicMaterial } from 'three'
import { domain, type Pose, type Ref } from '../domain'
import { t } from '../i18n'
import { TRAIL_MINUTES, wayOf } from '../store/replay'
import { useTick } from '../store/useStore'
import { cam } from './camera'
import { SceneHtml } from './SceneHtml'
import { ribbonOf, trailOf, type Stop } from './way'

const lineMat = new MeshBasicMaterial({ color: '#5b76c9', vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide })
const stopMat = new MeshBasicMaterial({ color: '#5b76c9', transparent: true, opacity: 0.55, depthWrite: false })
const stopGeo = new CircleGeometry(1, 32).rotateX(-Math.PI / 2)

/** Under this zoom the minutes at the stops are left out: they would lie over each other. */
const WORDS_FROM = 9
/** The longest stops say how long, as many as this, if on screen they are this far from each other and from the pick. */
const SAID = 4
const CLEAR_PX = 60

/** Metres above what a thing stands on: clear of everything a domain paints on its floors. */
const LIFT = 0.19

const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }

/**
 * The way a picked thing has come in the last half hour of the clock, fainter the longer ago, with a disc where it stood:
 * the larger, the longer. It is read from what the view has recorded, so it is there only as far back as that goes, and
 * not at all for a thing whose place is not known (`Recordable.trace`).
 */
export function Trail({ target }: { target: Ref }) {
  const tick = useTick()
  const [close, setClose] = useState(cam.zoom >= WORDS_FROM)
  useFrame(() => {
    if (cam.zoom >= WORDS_FROM !== close) setClose(!close)
  })
  const drawn = useMemo(() => {
    void tick
    const way = wayOf(target)
    if (!way || !domain().poseOf(target, pose)) return null
    const trail = trailOf(way.samples, { gap: way.gap, near: Math.min(4, Math.max(1, pose.d * 0.35)), least: 1 })
    if (!trail) return null
    const width = Math.min(0.9, Math.max(0.3, pose.w * 0.3))
    const here = { x: pose.x, z: pose.z, room: pose.d * 0.7 }
    return { ...trail, here, width, ribbon: ribbonOf(trail.lines, width, way.to - TRAIL_MINUTES, way.to) }
  }, [target, tick])
  const ribbon = drawn?.ribbon
  useEffect(() => () => ribbon?.dispose(), [ribbon])
  if (!drawn) return null
  // Where it stands now it covers the place itself, and its own pill is over it.
  const stops = drawn.stops.filter((s) => !s.now)
  const said: Stop[] = []
  for (const s of close ? stops : []) {
    const clear = CLEAR_PX / cam.zoom
    const far = (p: { x: number; z: number }, room: number) => Math.hypot(p.x - s.x, p.z - s.z) > room
    if (said.length < SAID && far(drawn.here, Math.max(clear, drawn.here.room)) && said.every((p) => far(p, clear))) said.push(s)
  }
  return (
    <group position-y={LIFT}>
      <mesh geometry={drawn.ribbon} material={lineMat} frustumCulled={false} renderOrder={3} />
      {stops.map((s) => (
        <mesh key={`${s.x.toFixed(1)}:${s.z.toFixed(1)}`} geometry={stopGeo} material={stopMat} position={[s.x, s.y + 0.005, s.z]} scale={drawn.width * Math.min(3.2, 1.1 + Math.sqrt(s.minutes) * 0.45)} renderOrder={3} />
      ))}
      {said.map((s) => (
        <SceneHtml key={`${s.x.toFixed(1)}:${s.z.toFixed(1)}`} position={[s.x, s.y, s.z]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <span className="trail-stop">{t('{n} min', { n: Math.round(s.minutes) })}</span>
        </SceneHtml>
      ))}
    </group>
  )
}
