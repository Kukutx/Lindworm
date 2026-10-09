import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { SITES, SITE_ORDER } from '../data/sites'
import { poseOf, type Pose } from '../sim/view'
import { useStore } from '../store/useStore'
import { ELEVATION, FOV, ZOOM_MAX, ZOOM_MIN, cam, panBy, panelShift, zoomBy } from './camera'
import { registerCanvas, syncCursor } from './interaction'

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

  useEffect(() => {
    const el = gl.domElement
    registerCanvas(el)
    let drag: { x: number; y: number; rotate: boolean; moved: number } | null = null

    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return
      drag = { x: e.clientX, y: e.clientY, rotate: e.button === 2 || e.shiftKey, moved: 0 }
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      drag.x = e.clientX
      drag.y = e.clientY
      drag.moved += Math.abs(dx) + Math.abs(dy)
      if (drag.moved < 5) return
      if (!cam.dragging) {
        cam.dragging = true
        // taking the wheel ends any follow
        if (cam.follow) useStore.getState().toggleFollow()
        useStore.getState().setHover(null)
        syncCursor()
      }
      if (drag.rotate) cam.az = cam.gaz = cam.az - dx * 0.006
      else panBy(dx, dy)
    }
    const up = () => {
      drag = null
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
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', menu)
    }
  }, [gl])

  useFrame(({ camera, size, scene }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    // Framing is tuned for 1440 x 900; tall, narrow windows borrow some height.
    cam.scale = Math.max(size.width / 1440, Math.min(size.height / 900, size.width / 1000))

    if (cam.follow && poseOf(cam.follow, pose)) {
      const [dx, dz] = panelShift()
      cam.gx = pose.x + dx
      cam.gz = pose.z + dz
    }
    const k = 1 - Math.exp(-dt * 4.2)
    cam.x += (cam.gx - cam.x) * k
    cam.z += (cam.gz - cam.z) * k
    cam.az += (cam.gaz - cam.az) * (1 - Math.exp(-dt * 6))
    cam.gzoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.gzoom))
    cam.zoom *= Math.pow(cam.gzoom / cam.zoom, 1 - Math.exp(-dt * 5))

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
      const texel = (shadowHalf.current * 2) / 4096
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
      if (!cam.dragging && Math.abs(cam.gx - cam.x) + Math.abs(cam.gz - cam.z) > 6) return
      if (st.overview) {
        if (cam.zoom > 7.5) useStore.setState({ overview: false })
        return
      }
      let best = st.activeSite
      let bestD = Infinity
      for (const id of SITE_ORDER) {
        const s = SITES[id]
        const d = Math.hypot(s.origin[0] - cam.x, (s.origin[1] - cam.z) * 1.1)
        if (d < bestD) {
          bestD = d
          best = id
        }
      }
      if (bestD < 58) st.setActiveSite(best)
    }
  })

  return (
    <>
      <hemisphereLight args={['#f5f8ff', '#c2ccf4', 2.25]} />
      <ambientLight intensity={0.42} />
      <directionalLight
        ref={light}
        intensity={0.66}
        color="#fff0d4"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-near={20}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
    </>
  )
}
