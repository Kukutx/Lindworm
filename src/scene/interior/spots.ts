import type { EntityRef } from '../../types'

/**
 * Where things inside the hall now stand on its floor, in metres from the
 * hall's middle: kept up to date by the interior scene, so that a pick can be
 * framed where it is. Empty while no hall is shown.
 */
export const indoorSpots = new Map<string, { x: number; z: number }>()

export const spotKey = (ref: EntityRef) => `${ref.kind}:${ref.id}`
