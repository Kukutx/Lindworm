import type { EntityRef } from '../../types'

/** Where something stands on the hall's floor, in metres from the hall's middle, and which way it faces. */
export interface Spot {
  x: number
  z: number
  heading?: number
}

/**
 * Where things inside the hall now stand: kept up to date by the interior
 * scene, so that a pick can be framed and marked where it is. Empty while no
 * hall is shown.
 */
export const indoorSpots = new Map<string, Spot>()

export const spotKey = (ref: EntityRef) => `${ref.kind}:${ref.id}`
