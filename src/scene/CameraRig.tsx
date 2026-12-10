import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { poseOf, type Pose } from '../sim/view'
import { reducedMotion } from '../app/motion'
import { useStore } from '../store/useStore'
import { ELEVATION, FOV, INDOOR, OVERVIEW_LEAVE, ZOOM_MAX, ZOOM_MIN, cam, frameScale, holdAt, holdInHall, panBy, siteInView, zoomBy } from './camera'
import { indoorSpots, spotKey } from './interior/spots'
import { registerCanvas, syncCursor } from './interaction'
import { TIERS } from './quality'
import { LOOKS } from './theme'

/** How far back the orthographic camera sits; any distance gives the same picture. */
const ORTHO_DISTANCE = 420
const HALF_FOV_TAN = Math.tan((FOV * Math.PI) / 360)
const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
const LIGHT_DIR = new THREE.Vector3(-0.62, 1.0, 0.3).normalize()
const LIGHT_RIGHT = new THREE.Vector3(0, 1, 0).cross(LIGHT_DIR).normalize()
const LIGHT_UP = LIGHT_DIR.clone().cross(LIGHT_RIGHT).normalize()
const CORNERS = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
]
const origin = new THREE.Vector3()
const ray = new THREE.Vector3()

/**
 * Strategy-game camera: drag pans, wheel zooms, right-drag (or shift-drag)
 * turns the scene about the vertical axis. Elevation never changes, so the
 * view cannot flip. Two lenses share the same framing: a narrow perspective
 * (buildings recede slightly, as in a miniature) and a true isometric.
 */
export function CameraRig() {
  const gl = useThree((s) => s.gl)
  const set = useThree((s) => s.set)
  const projection = useStore((s) => s.projection)
  const look = LOOKS[useStore((s) => s.theme)]
  const shadowMap = TIERS[useStore((s) => s.tier)].shadowMap
  const light = useRef<THREE.DirectionalLight>(null)
  const siteClock = useRef(0)
  const shadowHalf = useRef(0)
  const perspective = useMemo(() => new THREE.PerspectiveCamera(FOV, 1, 5, 4000), [])
  const isometric = useMemo(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1600), [])

  // Hand the chosen lens to the renderer; picking and labels follow automatically.
  useLayoutEffect(() => {
    cam.perspective = projection === 'perspective'
    set({ camera: cam.perspective ? perspective : isometric })
  }, [projection, perspective, isometric, set])

  // A shadow map is allocated at one size; changing tier means dropping it so the next frame makes a new one.
  useEffect(() => {
    const l = light.current
    if (!l) return
    l.shadow.map?.dispose()
    l.shadow.map = null
    shadowHalf.current = 0
  }, [shadowMap])

  useEffect(() => {
    const el = gl.domElement
    registerCanvas(el)
    let drag: { x: number; y: number; rotate: boolean; moved: number } | null = null
    // Fingers on the glass: one pans, two pinch to zoom and twist to turn.
    const touches = new Map<number, { x: number; y: number }>()
    let pinch: { distance: number; angle: number } | null = null
    const span = () => {
      const [a, b] = [...touches.values()]
      return { distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) }
    }
    const grab = () => {
      if (cam.dragging) return
      cam.dragging = true
      // taking the wheel ends any follow
      if (cam.follow) useStore.getState().toggleFollow()
      useStore.getState().setHover(null)
      syncCursor()
    }

    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (touches.size === 2) {
          pinch = span()
          drag = null
          grab()
          return
        }
      }
      if (e.button !== 0 && e.button !== 2) return
      drag = { x: e.clientX, y: e.clientY, rotate: e.button === 2 || e.shiftKey, moved: 0 }
    }
    const move = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (pinch && touches.size === 2) {
          const now = span()
          if (pinch.distance > 0) zoomBy(now.distance / pinch.distance)
          let turn = now.angle - pinch.angle
          if (turn > Math.PI) turn -= Math.PI * 2
          if (turn < -Math.PI) turn += Math.PI * 2
          cam.az = cam.gaz = cam.az - turn
          pinch = now
          return
        }
      }
      if (!drag) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      drag.x = e.clientX
      drag.y = e.clientY
      drag.moved += Math.abs(dx) + Math.abs(dy)
      if (drag.moved < 5) return
      grab()
      if (drag.rotate) cam.az = cam.gaz = cam.az - dx * 0.006
      else panBy(dx, dy)
    }
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId)
      pinch = null
      drag = null
      // Lifting one of two fingers leaves the other to carry on panning.
      const rest = [...touches.values()][0]
      if (rest) {
        drag = { x: rest.x, y: rest.y, rotate: false, moved: 5 }
        return
      }
      if (cam.dragging) {
        cam.dragging = false
        cam.dragEndedAt = performance.now()
        syncCursor()
      }
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(Math.exp(-e.deltaY * 0.0011))
    }
    const menu = (e: Event) => e.preventDefault()

    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', menu)
    }
  }, [gl])

  useFrame(({ camera, size, scene }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    cam.scale = frameScale(size.width, size.height)

    if (cam.follow) {
      // In the yard where the world has it; inside a hall where the hall has it, while it shows it.
      const spot = cam.bounds && indoorSpots.get(spotKey(cam.follow))
      const found = cam.bounds ? !!spot : poseOf(cam.follow, pose)
      if (found) {
        // Where a pick is framed: clear of the panels, or above the sheet while it is open.
        const [dx, dz] = holdAt(cam.hold)
        cam.gx = (spot ? INDOOR.x + spot.x : pose.x) + dx
        cam.gz = (spot ? INDOOR.z + spot.z : pose.z) + dz
      }
    }
    holdInHall()
    // With reduced motion the camera cuts to where it is going instead of gliding there.
    const cut = reducedMotion()
    const k = cut ? 1 : 1 - Math.exp(-dt * 4.2)
    // What eases is the point in the middle of the room the panels leave (the hold off the centre), not the
    // screen's middle, so that a turn keeps that point, where a pick is framed, in place.
    const hs = cam.hold.side / cam.gzoom
    const hu = cam.hold.up / cam.gzoom
    let cos = Math.cos(cam.az)
    let sin = Math.sin(cam.az)
    let mx = cam.x - (cos * hs + sin * hu)
    let mz = cam.z - (cos * hu - sin * hs)
    cos = Math.cos(cam.gaz)
    sin = Math.sin(cam.gaz)
    mx += (cam.gx - (cos * hs + sin * hu) - mx) * k
    mz += (cam.gz - (cos * hu - sin * hs) - mz) * k
    cam.az += (cam.gaz - cam.az) * (cut ? 1 : 1 - Math.exp(-dt * 6))
    cos = Math.cos(cam.az)
    sin = Math.sin(cam.az)
    cam.x = mx + cos * hs + sin * hu
    cam.z = mz + cos * hu - sin * hs
    cam.gzoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.gzoom))
    cam.zoom *= Math.pow(cam.gzoom / cam.zoom, cut ? 1 : 1 - Math.exp(-dt * 5))

    // Both lenses show the focus point at the same scale: `px` pixels per metre.
    const px = cam.zoom * cam.scale
    const ce = Math.cos(ELEVATION)
    let distance = ORTHO_DISTANCE
    if (camera instanceof THREE.PerspectiveCamera) {
      distance = size.height / (2 * px * HALF_FOV_TAN)
      camera.aspect = size.width / size.height
      // keep depth precision tight at any range, so ground markings never shimmer
      camera.near = Math.max(2, distance * 0.2)
      camera.far = distance * 5 + 600
    } else if (camera instanceof THREE.OrthographicCamera) {
      camera.left = -size.width / 2
      camera.right = size.width / 2
      camera.top = size.height / 2
      camera.bottom = -size.height / 2
      camera.zoom = px
    }
    camera.position.set(cam.x + Math.sin(cam.az) * ce * distance, Math.sin(ELEVATION) * distance, cam.z + Math.cos(cam.az) * ce * distance)
    camera.lookAt(cam.x, 0, cam.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    // Aerial perspective: with the perspective lens the far city pales into the horizon.
    const fog = scene.fog as THREE.Fog | null
    if (fog) {
      fog.near = cam.perspective ? distance * 1.35 : 1e5
      fog.far = cam.perspective ? distance * 3.1 : 2e5
    }

    // Where the corners of the screen meet the ground, for the minimap.
    CORNERS.forEach(([nx, ny], i) => {
      if (cam.perspective) {
        origin.copy(camera.position)
        ray.set(nx, ny, 0.5).unproject(camera).sub(origin)
      } else {
        origin.set(nx, ny, -1).unproject(camera)
        camera.getWorldDirection(ray)
      }
      const t = -origin.y / ray.y
      cam.corners[i * 2] = origin.x + ray.x * t
      cam.corners[i * 2 + 1] = origin.z + ray.z * t
    })

    // Keep the shadow frustum wrapped around what is on screen.
    const l = light.current
    if (l) {
      const reach = cam.perspective ? 0.7 : 0.56
      const half = Math.max(38, Math.hypot(size.width / px, size.height / px / Math.sin(ELEVATION)) * reach)
      if (Math.abs(half - shadowHalf.current) / half > 0.04) {
        shadowHalf.current = half
        const sc = l.shadow.camera
        sc.left = -half
        sc.right = half
        sc.top = half
        sc.bottom = -half
        sc.updateProjectionMatrix()
      }
      // Move the light in whole shadow-map texels so shadow edges do not crawl while panning.
      const texel = (shadowHalf.current * 2) / (shadowMap || 4096)
      const u = cam.x * LIGHT_RIGHT.x + cam.z * LIGHT_RIGHT.z
      const v = cam.x * LIGHT_UP.x + cam.z * LIGHT_UP.z
      const du = Math.round(u / texel) * texel - u
      const dv = Math.round(v / texel) * texel - v
      const tx = cam.x + LIGHT_RIGHT.x * du + LIGHT_UP.x * dv
      const ty = LIGHT_UP.y * dv
      const tz = cam.z + LIGHT_RIGHT.z * du + LIGHT_UP.z * dv
      l.target.position.set(tx, ty, tz)
      l.position.set(tx + LIGHT_DIR.x * 300, ty + LIGHT_DIR.y * 300, tz + LIGHT_DIR.z * 300)
      l.target.updateMatrixWorld()
    }

    // The site nearest the centre of the view becomes the active one.
    siteClock.current += dt
    if (siteClock.current > 0.25) {
      siteClock.current = 0
      const st = useStore.getState()
      // Indoors there is only the one site to be at.
      if (cam.bounds) return
      if (!cam.dragging && Math.abs(cam.gx - cam.x) + Math.abs(cam.gz - cam.z) > 6) return
      if (st.overview) {
        if (cam.zoom > OVERVIEW_LEAVE) useStore.setState({ overview: false })
        return
      }
      const site = siteInView()
      if (site) st.setActiveSite(site)
    }
  })

  return (
    <>
      <hemisphereLight args={[look.sky, look.bounce, look.hemisphere]} />
      <ambientLight intensity={look.ambient} />
      <directionalLight
        ref={light}
        intensity={look.sun}
        color={look.sunColor}
        castShadow={shadowMap > 0}
        shadow-mapSize={[shadowMap || 512, shadowMap || 512]}
        shadow-camera-near={20}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
    </>
  )
}
