import type { Pose } from '../../sim/view'
import { findTruck, world } from '../../sim/world'
import type { EntityKind, EntityRef, Truck } from '../../types'
import type { Size } from '../../../../scene/Marker'
import { DOOR } from './plan'
import { indoorSpots, spotKey } from '../../../../scene/spots'

/**
 * How a pick is framed indoors: its size, how far ahead of where it stands its middle is
 * (as in the yard), and whether it shows through what hides it: a forklift works among the
 * racks, out of sight from most views, while docks, trucks and chargers stand by the walls.
 */
const PICKED: Partial<Record<EntityKind, { size: Size; ahead?: number; through?: boolean }>> = {
  dock: { size: [DOOR.width + 0.6, DOOR.height + 0.9, 0.9] },
  truck: { size: [3.0, 4.0, 9.3] },
  // Round the load on its forks too (carried 1.84 m ahead, 0.67 m to its front): the shell must hold it.
  forklift: { size: [1.6, 2.6, 3.8], ahead: 0.65, through: true },
  charger: { size: [0.9, 1.75, 1.05] },
}

/** The frame round a pick of this kind indoors; null for what the hall does not show. */
export const pickedSize = (kind: EntityKind): Size | null => PICKED[kind]?.size ?? null

/** Whether the hall draws a truck: backed up to its door, reversing in or being worked (DoorUnit, InteriorScene). */
export const atDoor = (t: Truck) => t.phase === 'working' || (t.phase === 'docking' && t.leg === 2)

/**
 * Whether its site's hall shows a pick: its bays, forklifts and chargers always, a truck only while it is at
 * the door it is booked at. One on the road or at the gate is out in the yard.
 */
export function shownInHall(ref: EntityRef) {
  if (!pickedSize(ref.kind)) return false
  if (ref.kind !== 'truck') return true
  const t = findTruck(ref.id)
  return !!t && atDoor(t) && world.docks.some((d) => d.id === t.dockId && d.truckId === t.id)
}

/** Whether a pick of this kind shows through the racks that hide it. */
export const showsThrough = (kind: EntityKind) => !!PICKED[kind]?.through

/** Puts a pick where it now stands in the hall; false while the hall does not show it. */
export function placePicked(ref: EntityRef, out: Pose): boolean {
  const look = PICKED[ref.kind]
  const spot = look && indoorSpots.get(spotKey(ref))
  if (!look || !spot) return false
  const heading = spot.heading ?? 0
  const ahead = look.ahead ?? 0
  out.x = spot.x + Math.sin(heading) * ahead
  out.z = spot.z + Math.cos(heading) * ahead
  out.y = 0
  out.heading = heading
  out.w = look.size[0]
  out.h = look.size[1]
  out.d = look.size[2]
  return true
}
