import * as THREE from 'three'
import { domain, type Portrait } from '../domain'
import { ELEVATION, HOME_AZIMUTH } from './camera'

/**
 * Renders the same models the scene uses into small transparent PNGs, so the
 * panels show the real object rather than a stand-in icon. Where the renderer
 * cannot start (no WebGL2, graphics switched off) there are no pictures, and
 * the panels go on without them.
 */
const SIZE = 168
const cache = new Map<string, string>()
let unavailable = false
let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400)

function stage() {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(1)
    renderer.setSize(SIZE, SIZE, false)
    renderer.toneMapping = THREE.NoToneMapping
    scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight('#f5f8ff', '#c2ccf4', 2.25))
    scene.add(new THREE.AmbientLight('#ffffff', 0.42))
    const sun = new THREE.DirectionalLight('#fff0d4', 0.66)
    sun.position.set(-0.62, 1, 0.3)
    scene.add(sun)
  }
  return { renderer: renderer!, scene: scene! }
}

function shoot({ object, azimuth = HOME_AZIMUTH, elevation = ELEVATION, pad = 1.06 }: Portrait) {
  const { renderer, scene } = stage()
  scene.add(object)
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  const centre = box.getCenter(new THREE.Vector3())
  const ce = Math.cos(elevation)
  // Far enough back to have all of it before the lens, a town as well as a pump.
  const back = Math.max(120, box.getSize(new THREE.Vector3()).length())
  const dir = new THREE.Vector3(Math.sin(azimuth) * ce, Math.sin(elevation), Math.cos(azimuth) * ce)
  camera.position.copy(centre).addScaledVector(dir, back)
  camera.far = back * 3.4
  camera.lookAt(centre)
  camera.updateMatrixWorld(true)
  // fit the box's silhouette
  let half = 0
  const v = new THREE.Vector3()
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(camera.matrixWorldInverse)
    half = Math.max(half, Math.abs(v.x), Math.abs(v.y))
  }
  half *= pad
  camera.left = -half
  camera.right = half
  camera.top = half
  camera.bottom = -half
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  const url = renderer.domElement.toDataURL('image/png')
  scene.remove(object)
  return url
}

/** A picture of the model, or null where this browser cannot draw one. */
export function thumbnail(key: string): string | null {
  const hit = cache.get(key)
  if (hit) return hit
  if (unavailable) return null
  try {
    const portrait = domain().portrait(key)
    if (!portrait) return null
    const url = shoot(portrait)
    cache.set(key, url)
    return url
  } catch (error) {
    // Asked during a panel's render: a throw here would take the whole interface down, not just the picture.
    unavailable = true
    console.warn('[lindworm] object pictures are off: the renderer could not start', error)
    return null
  }
}
