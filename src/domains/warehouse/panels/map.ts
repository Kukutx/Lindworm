import { fillOn } from '../../../components/ui/contrast'
import type { MiniMapSpec } from '../../../domain'
import { CARRIERS } from '../data/catalog'
import { BLOCK_HX, BLOCK_HZ, SITES } from '../data/sites'
import { world } from '../sim/world'
import type { CarrierId } from '../types'
import { City } from './City'

/** A carrier's colour as it is now, on the dark theme (`dark`) as the lists draw it there. */
export const carrierFill = (id: CarrierId, dark: boolean) => fillOn(CARRIERS[id].color, dark)

const VIEW = { x: -152, z: -62, w: 304, d: 292 }
/** The five sites' city and every truck on the move. */
export const map: MiniMapSpec = {
  useView: () => VIEW,
  Ground: City,
  marks: () => world.trucks.length,
  mark(index, dark) {
    const t = world.trucks[index]
    return t && t.phase !== 'scheduled' ? { x: t.x, z: t.z, fill: carrierFill(t.carrier, dark) } : null
  },
  // In its block's back corner, where no truck stands.
  nameAt: (id) => [SITES[id].origin[0] - BLOCK_HX + 5, SITES[id].origin[1] - BLOCK_HZ + 15],
}
