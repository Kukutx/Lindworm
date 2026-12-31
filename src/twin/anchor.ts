import { onPlane } from './mapping'
import type { Point } from './outline'

/** Where a model's origin is on the earth, and which way its far side looks. */
export interface Anchor {
  at: [number, number]
  north?: number
}

/** From a town's own plan, in metres, to that of the model it stands around: turned, and moved. */
export function planOf({ origin, north = 0 }: { origin: [number, number]; north?: number }, anchor?: Anchor): (x: number, z: number) => Point {
  const RAD = Math.PI / 180
  const turn = ((anchor?.north ?? north) - north) * RAD
  const [east, up] = anchor ? onPlane(anchor.at, ...origin) : [0, 0]
  const far = (anchor?.north ?? 0) * RAD
  const [ox, oz] = [east * Math.cos(far) - up * Math.sin(far), -(up * Math.cos(far) + east * Math.sin(far))]
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
  return (x, z) => [ox + x * cos + z * sin, oz - x * sin + z * cos]
}
