import type { Place } from '../../domain'
import type { PlaceModel, TwinModel } from '../../twin/model'

/** Where the camera looks at a model's places from: worked out from their sizes, where the model does not say. */

const ELEVATION = (33 * Math.PI) / 180
const HOME = (52 * Math.PI) / 180
/** What a view keeps between the panels of a 1440 by 900 window, in px. */
const ROOM = { across: 860, down: 600 }

/** How high the buildings of a place reach. */
const topOf = (place: PlaceModel) => Math.max(3, ...(place.structures ?? []).map((s) => (s.at?.[1] ?? 0) + (s.size[1] ?? s.size[0])))

/** Metres along the screen a rectangle on the ground takes, at a heading. */
function along([w, d]: readonly number[], az: number) {
  const [sin, cos] = [Math.abs(Math.sin(az)), Math.abs(Math.cos(az))]
  return { across: w * cos + d * sin, down: (w * sin + d * cos) * Math.sin(ELEVATION) }
}

export function placeOf(place: PlaceModel, name: string): Place {
  const [w, d] = place.size
  const top = topOf(place)
  const { focus, zoom, turn = 0 } = place.view ?? {}
  const rad = (turn * Math.PI) / 180
  const seen = along([w, d], HOME + rad)
  return {
    id: place.id,
    name,
    address: place.address,
    kind: place.kind,
    accent: place.accent ?? '#2f5cea',
    origin: place.origin,
    focus: focus ?? [0, 0],
    zoom: zoom ?? Math.min(26, ROOM.across / seen.across, ROOM.down / (seen.down + top * Math.cos(ELEVATION))),
    turn: rad,
    labelAt: [0, Math.min(top, 12), 0],
    bounds: { c: [0, top / 2, 0], s: [w, top, d] },
  }
}

/** The view of them all: the middle of the ground they take up, and the metres it needs along the screen. */
export function networkOf({ places }: TwinModel) {
  const x = places.flatMap((p) => [p.origin[0] - p.size[0] / 2, p.origin[0] + p.size[0] / 2])
  const z = places.flatMap((p) => [p.origin[1] - p.size[1] / 2, p.origin[1] + p.size[1] / 2])
  const [x0, x1, z0, z1] = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)]
  // The corners as they stand on the screen, not their box: places on a diagonal line up along it.
  const [sin, cos] = [Math.sin(HOME), Math.cos(HOME)]
  const corners = places.flatMap((p) => [-1, 1].flatMap((i) => [-1, 1].map((k) => [p.origin[0] + (i * p.size[0]) / 2, p.origin[1] + (k * p.size[1]) / 2] as const)))
  const across = corners.map(([cx, cz]) => cx * cos - cz * sin)
  const down = corners.map(([cx, cz]) => (cx * sin + cz * cos) * Math.sin(ELEVATION))
  const [a, b] = [(Math.max(...across) + Math.min(...across)) / 2, (Math.max(...down) + Math.min(...down)) / 2 / Math.sin(ELEVATION)]
  return {
    box: { x: x0, z: z0, w: x1 - x0, d: z1 - z0 },
    network: { x: a * cos + b * sin, z: -a * sin + b * cos, across: Math.max(60, (Math.max(...across) - Math.min(...across)) * 1.5), down: Math.max(40, (Math.max(...down) - Math.min(...down)) * 1.35) },
  }
}
