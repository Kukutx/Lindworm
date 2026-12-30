import type { Place } from '../../domain'
import type { FloorModel, PlaceModel, TwinModel } from '../../twin/model'

/** Where the camera looks at a model's places from: their whole size, where the model does not say. */

const ELEVATION = (33 * Math.PI) / 180
const HOME = (52 * Math.PI) / 180
/** As close as a home view comes to a small place, in px per metre. */
const NEAREST = 60

/** How high the buildings of a place reach, and its storeys, each from where its floor lies. */
const topOf = ({ structures = [], floors = [] }: Pick<PlaceModel, 'structures' | 'floors'>): number =>
  Math.max(3, ...structures.map((s) => (s.at?.[1] ?? 0) + (s.shape === 'prism' ? s.size[0] : (s.size[1] ?? s.size[0]))), ...floors.map((f) => f.y + topOf({ structures: f.structures })))

/** A place as the camera takes it: the whole of it, or one of its storeys, which is framed for itself. */
export function placeOf(place: PlaceModel, name: string, floor?: FloorModel): Place {
  const [w, d] = floor ? (floor.size ?? place.size) : place.size
  const [cx, cz] = floor?.at ?? [0, 0]
  const top = topOf(floor ?? place)
  const { turn = 0 } = place.view ?? {}
  const { focus, zoom } = floor ? {} : (place.view ?? {})
  return {
    id: place.id,
    name,
    address: place.address,
    kind: place.kind,
    accent: place.accent ?? '#2f5cea',
    origin: place.origin,
    focus: focus ?? [0, 0],
    zoom: zoom ?? NEAREST,
    fits: zoom === undefined,
    vast: zoom !== undefined && place.bare,
    turn: (turn * Math.PI) / 180,
    labelAt: [cx, place.floors?.length ? top : Math.min(top, 12), cz],
    bounds: { c: [cx, top / 2, cz], s: [w, top, d] },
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
