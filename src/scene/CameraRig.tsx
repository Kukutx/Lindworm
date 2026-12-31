import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { domain } from '../domain'
import { reducedMotion } from '../app/motion'
import { noRoom } from '../app/layout'
import { notePick, trackFollow, useStore, viewWaits } from '../store/useStore'
import { ELEVATION, FOV, OVERVIEW_LEAVE, ZOOM_MAX, cam, frameScale, holdInHall, keepFinite, landAt, networkScale, siteInView, zoomMin } from './camera'
import { registerCanvas, steer } from './interaction'
import { TIERS } from './quality'
import { sky, sunLight, themeLight, towards } from './sky'
import { sunNow, useSun } from '../store/sunStudy'

/** How far back the orthographic camera sits at least; any distance gives the same picture, as long as all of the ground on screen lies between the lens and what it still draws. */
const ORTHO_DISTANCE = 420
const HALF_FOV_TAN = Math.tan((FOV * Math.PI) / 360)
const UP = new THREE.Vector3(0, 1, 0)
const lightRight = new THREE.Vector3()
const lightUp = new THREE.Vector3()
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
 * turns the scene about the vertical axis, through the point in the middle of
 * the room the panels leave (`cam.hold`). Elevation never changes, so the
 * view cannot flip. Two lenses share the same framing: a narrow perspective
 * (buildings recede slightly, as in a miniature) and a true isometric.
 */
export function CameraRig() {
  const gl = useThree((s) => s.gl)
  const set = useThree((s) => s.set)
  const projection = useStore((s) => s.projection)
  const theme = useStore((s) => s.theme)
  const studied = useStore((s) => s.sunStudy)
  const resting = useMemo(() => themeLight(theme, !!domain().sun), [theme])
  const shadowMap = TIERS[useStore((s) => s.tier)].shadowMap
  const light = useRef<THREE.DirectionalLight>(null)
  const dome = useRef<THREE.HemisphereLight>(null)
  const ambient = useRef<THREE.AmbientLight>(null)
  const lit = useRef(false)
  const siteClock = useRef(0)
  const shadowHalf = useRef(0)
  const shadowOff = useRef(0)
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
    registerCanvas(gl.domElement)
    return steer(gl.domElement)
  }, [gl])

  useFrame(({ camera, size, scene }, dtRaw) => {
    // A window with no size (an embed hidden, or collapsed to nothing) shows nothing: the view waits as it is.
    // (The canvas keeps the last size it had, so it is the window's that says so.)
    if (noRoom()) return
    const dt = Math.min(dtRaw, 0.1)
    cam.scale = frameScale(size.width, size.height)

    trackFollow()
    holdInHall()
    keepFinite()
    // With reduced motion the camera cuts to where it is going instead of gliding there.
    const cut = reducedMotion()
    const k = cut ? 1 : 1 - Math.exp(-dt * 4.2)
    const near = cut ? 1 : 1 - Math.exp(-dt * 5)
    cam.gzoom = Math.max(zoomMin(), Math.min(ZOOM_MAX, cam.gzoom))
    const { pivot } = cam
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
    const before = cam.zoom
    cam.zoom *= Math.pow(cam.gzoom / cam.zoom, near)
    if (pivot) {
      // Zooming to the pointer: that point of the ground keeps its place on screen at every zoom on the way.
      const [by, left] = [before / cam.zoom, cam.gzoom / cam.zoom]
      cam.x = pivot.x + (cam.x - pivot.x) * by
      cam.z = pivot.z + (cam.z - pivot.z) * by
      cam.x += (pivot.x + (cam.gx - pivot.x) * left - cam.x) * k
      cam.z += (pivot.z + (cam.gz - pivot.z) * left - cam.z) * k
      if (Math.abs(left - 1) < 1e-4) cam.pivot = null
    } else {
      cam.x = mx + cos * hs + sin * hu
      cam.z = mz + cos * hu - sin * hs
    }

    cam.y += (landAt(cam.x, cam.z) - cam.y) * k

    // Both lenses show the focus point at the same scale: `px` pixels per metre.
    const px = cam.zoom * cam.scale
    const ce = Math.cos(ELEVATION)
    let distance = Math.max(ORTHO_DISTANCE, (size.height / px) * 1.2)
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
      camera.far = Math.max(1600, distance * 3.8)
    }
    camera.position.set(cam.x + Math.sin(cam.az) * ce * distance, cam.y + Math.sin(ELEVATION) * distance, cam.z + Math.cos(cam.az) * ce * distance)
    camera.lookAt(cam.x, cam.y, cam.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    // The light eases to what it is to be: another theme, or the sun where it stands. The first time it is simply there.
    const now = useSun.getState()
    const sun = studied ? sunNow(now) : null
    towards(sun ? sunLight(sun.sun, sun.way) : resting, cut || !lit.current ? 1 : 1 - Math.exp(-dt * 7))
    lit.current = true
    if (dome.current && ambient.current) {
      dome.current.color.copy(sky.sky)
      dome.current.groundColor.copy(sky.bounce)
      dome.current.intensity = sky.hemisphere
      ambient.current.intensity = sky.ambient
    }
    if (scene.background instanceof THREE.Color) scene.background.copy(sky.backdrop)
    scene.fog?.color.copy(sky.backdrop)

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
      const t = (cam.y - origin.y) / ray.y
      cam.corners[i * 2] = origin.x + ray.x * t
      cam.corners[i * 2 + 1] = origin.z + ray.z * t
    })

    // Keep the shadow frustum wrapped around what is on screen.
    const l = light.current
    if (l) {
      l.color.copy(sky.sunColor)
      l.intensity = sky.sun
      lightRight.copy(UP).cross(sky.way).normalize()
      lightUp.copy(sky.way).cross(lightRight).normalize()
      const reach = cam.perspective ? 0.7 : 0.56
      const half = Math.max(38, Math.hypot(size.width / px, size.height / px / Math.sin(ELEVATION)) * reach)
      const wide = Math.max(1, half / 420)
      // The lower the light, the further off what throws a shadow into view may stand.
      const low = Math.max(0.05, sky.way.y)
      const off = Math.max(300 * wide, half * Math.sqrt(1 - low * low) + Math.min(1500, 70 / low))
      if (Math.abs(half - shadowHalf.current) / half > 0.04 || Math.abs(off - shadowOff.current) / off > 0.02) {
        shadowHalf.current = half
        shadowOff.current = off
        const sc = l.shadow.camera
        sc.left = -half
        sc.right = half
        sc.top = half
        sc.bottom = -half
        // A wide view's light stands further off, so that all of it lies in what the light sees.
        sc.far = Math.max(700 * wide, off * 2)
        l.shadow.normalBias = 0.04 * wide
        sc.updateProjectionMatrix()
      }
      // Move the light in whole shadow-map texels so shadow edges do not crawl while panning.
      const texel = (shadowHalf.current * 2) / (shadowMap || 4096)
      const u = cam.x * lightRight.x + cam.z * lightRight.z
      const v = cam.x * lightUp.x + cam.y * lightUp.y + cam.z * lightUp.z
      const du = Math.round(u / texel) * texel - u
      const dv = Math.round(v / texel) * texel - v
      const tx = cam.x + lightRight.x * du + lightUp.x * dv
      const ty = cam.y + lightUp.y * dv
      const tz = cam.z + lightRight.z * du + lightUp.z * dv
      l.target.position.set(tx, ty, tz)
      l.position.set(tx + sky.way.x * off, ty + sky.way.y * off, tz + sky.way.z * off)
      l.target.updateMatrixWorld()
    }

    // The site nearest the centre of the view becomes the active one.
    siteClock.current += dt
    if (siteClock.current > 0.25) {
      siteClock.current = 0
      const st = useStore.getState()
      notePick()
      // Indoors there is only the one site to be at; a view waiting to be framed says nothing yet.
      if (cam.bounds || viewWaits()) return
      if (!cam.dragging && Math.abs(cam.gx - cam.x) + Math.abs(cam.gz - cam.z) > 6) return
      if (st.overview) {
        if (cam.zoom > OVERVIEW_LEAVE * networkScale()) useStore.setState({ overview: false })
        return
      }
      const site = siteInView()
      if (site) st.setActiveSite(site)
    }
  })

  return (
    <>
      <hemisphereLight ref={dome} />
      <ambientLight ref={ambient} />
      <directionalLight
        ref={light}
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
