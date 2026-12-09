import * as THREE from 'three'
import { SITES } from '../data/sites'
import type { CarrierId, IconKey, PalletLook, SiteId } from '../types'
import { buildSite } from './buildings'
import { ELEVATION, HOME_AZIMUTH } from './camera'
import { Kit } from './kit'
import { C, decalMat, mats, trailerDecal } from './materials'
import { chargerGeo, containerGeo, forkliftBodyGeo, forkliftForksGeo, iconGeo, palletGeo, trailerDecalGeo, truckGeo } from './models'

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

function shoot(object: THREE.Object3D, azimuth = HOME_AZIMUTH, elevation = ELEVATION, pad = 1.06) {
  const { renderer, scene } = stage()
  scene.add(object)
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  const centre = box.getCenter(new THREE.Vector3())
  const ce = Math.cos(elevation)
  const dir = new THREE.Vector3(Math.sin(azimuth) * ce, Math.sin(elevation), Math.cos(azimuth) * ce)
  camera.position.copy(centre).addScaledVector(dir, 120)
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

const solid = (geo: THREE.BufferGeometry) => new THREE.Mesh(geo, mats().vc)

function dockModel() {
  const k = new Kit()
  k.box(3.6, 3.4, 0.3, '#e3e7f1', 0, 1.7, 0)
  k.box(2.3, 2.5, 0.1, '#2b3246', 0, 1.25, 0.14)
  for (const x of [-1.22, 1.22]) k.box(0.2, 2.7, 0.34, C.blue, x, 1.35, 0.06)
  k.box(2.64, 0.2, 0.34, C.blue, 0, 2.6, 0.06)
  k.box(2.2, 0.08, 1.5, C.yellow, 0, 0.3, 0.9, 0.02, [0.14, 0, 0])
  k.box(3.6, 0.3, 1.9, '#cfd5e4', 0, 0.15, 0.95)
  return solid(k.build())
}

export type ThumbKey =
  | `truck:${CarrierId}`
  | 'forklift'
  | `pallet:${PalletLook}`
  | `icon:${IconKey}`
  | `site:${SiteId}`
  | `container:${string}`
  | 'dock'
  | 'charger'

/** A picture of the model, or null where this browser cannot draw one. */
export function thumbnail(key: ThumbKey): string | null {
  const hit = cache.get(key)
  if (hit) return hit
  if (unavailable) return null
  try {
    const url = draw(key)
    cache.set(key, url)
    return url
  } catch (error) {
    // Asked during a panel's render: a throw here would take the whole interface down, not just the picture.
    unavailable = true
    console.warn('[waretrack] object pictures are off: the renderer could not start', error)
    return null
  }
}

function draw(key: ThumbKey): string {
  const [kind, arg] = key.split(':') as [string, string]
  let url: string
  if (kind === 'truck') {
    const g = new THREE.Group()
    g.add(solid(truckGeo(arg as CarrierId)), new THREE.Mesh(trailerDecalGeo(), decalMat(trailerDecal(arg as CarrierId))))
    url = shoot(g, HOME_AZIMUTH, 0.42)
  } else if (kind === 'forklift') {
    const g = new THREE.Group()
    g.add(solid(forkliftBodyGeo()), solid(forkliftForksGeo()))
    url = shoot(g, HOME_AZIMUTH + 0.5, 0.36)
  } else if (kind === 'pallet') url = shoot(solid(palletGeo(`${arg as PalletLook}:0`)), 0.7, 0.5)
  else if (kind === 'icon') url = shoot(solid(iconGeo(arg as IconKey)), 0.7, 0.55, 1.12)
  else if (kind === 'site') url = shoot(buildSite(arg as SiteId), HOME_AZIMUTH + (SITES[arg as SiteId].turn ?? 0), 0.5, 1.02)
  else if (kind === 'container') url = shoot(solid(containerGeo(arg)), 0.7, 0.45)
  else if (kind === 'dock') url = shoot(dockModel(), 0.55, 0.4)
  else url = shoot(solid(chargerGeo()), 0.6, 0.38)
  return url
}
