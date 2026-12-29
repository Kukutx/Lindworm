import * as THREE from 'three'
import type { Portrait } from '../../../domain'
import { HOME_AZIMUTH } from '../../../scene/camera'
import { Kit } from '../../../scene/kit'
import { C, decalMat, mats } from '../../../scene/materials'
import { SITES } from '../data/sites'
import type { CarrierId, IconKey, PalletLook } from '../types'
import { buildSite } from './buildings'
import { trailerDecal } from './decals'
import { chargerGeo, containerGeo, forkliftBodyGeo, forkliftForksGeo, iconGeo, palletGeo, trailerDecalGeo, truckGeo } from './models'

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
  | `site:${string}`
  | `container:${string}`
  | 'dock'
  | 'charger'

/** The model behind each picture the warehouse's panels show, and the angle it is taken from. */
export function portrait(key: string): Portrait | null {
  const [kind, arg] = key.split(':') as [string, string]
  const group = (...parts: THREE.Object3D[]) => new THREE.Group().add(...parts)
  switch (kind) {
    case 'truck':
      return { object: group(solid(truckGeo(arg as CarrierId)), new THREE.Mesh(trailerDecalGeo(), decalMat(trailerDecal(arg as CarrierId)))), elevation: 0.42 }
    case 'forklift':
      return { object: group(solid(forkliftBodyGeo()), solid(forkliftForksGeo())), azimuth: HOME_AZIMUTH + 0.5, elevation: 0.36 }
    case 'pallet':
      return { object: solid(palletGeo(`${arg as PalletLook}:0`)), azimuth: 0.7, elevation: 0.5 }
    case 'icon':
      return { object: solid(iconGeo(arg as IconKey)), azimuth: 0.7, elevation: 0.55, pad: 1.12 }
    case 'site':
      return { object: buildSite(arg), azimuth: HOME_AZIMUTH + (SITES[arg].turn ?? 0), elevation: 0.5, pad: 1.02 }
    case 'container':
      return { object: solid(containerGeo(arg)), azimuth: 0.7, elevation: 0.45 }
    case 'dock':
      return { object: dockModel(), azimuth: 0.55, elevation: 0.4 }
    case 'charger':
      return { object: solid(chargerGeo()), azimuth: 0.6, elevation: 0.38 }
    default:
      return null
  }
}
