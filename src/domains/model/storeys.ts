import { floorShown } from '../../store/useStore'
import type { Entity } from '../../twin/state'
import type { Twin } from './twin'

/**
 * Which storey of a building is on screen, and where that puts what stands in it. A storey shown by itself lies on the
 * ground, where the camera looks: the ones over it are away, and the ones under it would be out of sight.
 */

/** How high the floor of a storey is drawn; null while it is not. Of a place without storeys, and of what is on none: the ground. */
export function floorAt(twin: Twin, place: string | null, floor: string | null): number | null {
  const levels = place === null ? undefined : twin.levels.get(place)
  if (!levels) return 0
  const shown = floorShown(place!)
  if (shown === null) return floor === null ? 0 : (levels.get(floor) ?? 0)
  return shown === floor ? 0 : null
}

/**
 * How high the ground is under a point of a place, both on the plan. A place with a floor of its own is level, as its site
 * was made; what stands on open ground stands on that where it is.
 */
export function groundUnder({ land, origins, open }: Twin, place: string | null, x: number, z: number): number {
  if (!land) return 0
  const origin = place === null || open.has(place) ? undefined : origins.get(place)
  return origin ? land.at(...(origin as [number, number])) : land.at(x, z)
}

/** Whether something is among what a list of its place shows: all of it, or what is on the storey on screen. */
export function onScreen(twin: Twin, entity: Entity) {
  return floorAt(twin, entity.place, entity.floor) !== null
}
