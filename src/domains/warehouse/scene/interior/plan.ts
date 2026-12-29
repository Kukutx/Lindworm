import { SITES } from '../../data/sites'
import type { SiteId } from '../../types'

/**
 * Floor plan of a warehouse hall at true scale.
 *
 * The yard view draws its buildings as miniatures so that five sites and
 * their traffic fit on one screen; a truck there is nearly as long as a shed.
 * Step inside and the proportions are the real ones: a hall 50 to 86 m wide,
 * 3.5 m aisles, racking four to eight pallets high, and a forklift that looks
 * small in it.
 *
 * Coordinates are the hall's own, in metres: origin at the centre of the
 * floor, x across, z towards the dock doors (the front wall is at +depth/2).
 * Nothing here touches three.js, so the plan can be checked on its own.
 */
export interface HallSpec {
  width: number
  depth: number
  /** Clear height under the roof. */
  height: number
  /** Beam levels of racking. */
  levels: number
}

type Style = (typeof SITES)[SiteId]['style']

export const HALLS: Record<Style, HallSpec> = {
  depot: { width: 50, depth: 36, height: 9, levels: 4 },
  dc: { width: 86, depth: 50, height: 11, levels: 5 },
  cold: { width: 68, depth: 44, height: 11, levels: 5 },
  sawtooth: { width: 82, depth: 44, height: 8, levels: 3 },
  highbay: { width: 74, depth: 48, height: 16, levels: 8 },
}

/** Racking and floor dimensions, metres. */
export const RACK = {
  bay: 2.7,
  depth: 1.1,
  /** Gap between two rows standing back to back. */
  flue: 0.3,
  aisle: 3.5,
  level: 1.55,
  /** Height of the first beam above the floor. */
  first: 0.15,
}
/** How tall the racking's uprights stand: 0.25 m over the top beam (InteriorScene). */
export const rackHeight = (levels: number) => RACK.first + levels * RACK.level + 0.25
/** The perimeter wall, cut down to waist height: its height and thickness, and the cap along its top, 0.04 m wider each side (InteriorScene). */
export const WALL = { h: 1.3, t: 0.36, cap: 0.08 }
/** Depth of the staging floor behind the doors, and of the cross aisle beyond it. */
export const STAGING = 9
export const CROSS_AISLE = 3.6
/** Strip along the left wall for chargers and parked forklifts. */
export const SERVICE = 8
export const DOOR = { width: 3.2, height: 4.2 }
/** How far a truck still is from its door as it starts reversing the last metres onto it, beyond where it stands docked (InteriorScene). */
export const REVERSE = 16
/**
 * Ground before a wall with doors over which the view may be held, in metres: as far out as a
 * truck stands at the start of its reversing (4.7 m docked, and `REVERSE` more), so it is framed
 * there as anywhere else.
 */
export const APRON = 21

/**
 * Where the view may be held over a hall, in its own metres: the floor, and the apron before the
 * front wall and, in a hall with doors on its side wall, before that one too.
 */
export const hallBounds = (spec: HallSpec, sideDoors: boolean) => ({
  x0: -spec.width / 2,
  x1: spec.width / 2 + (sideDoors ? APRON : 0),
  z0: -spec.depth / 2,
  z1: spec.depth / 2 + APRON,
})

export interface Door {
  dockId: string
  label: string
  /** Centre of the opening on the wall line. */
  x: number
  z: number
  /** Front doors face +z; side doors (a cross-dock's outbound side) face +x. */
  wall: 'front' | 'side'
}

export interface RackRow {
  /** Centre line of the row; it runs along z from z0 to z1. */
  x: number
  z0: number
  z1: number
  bays: number
  /** +1 if the row is worked from the aisle on its +x side, −1 from the −x side. */
  face: 1 | -1
}

export interface RackSlot {
  x: number
  y: number
  z: number
  row: number
  level: number
  /** Where the slot lies across the hall, 0–1: decides which product is stored there. */
  share: number
  /** Fixed per slot, 0–1: the slot is full while its zone's fill level is above it. */
  rank: number
  /** Height of the load, as a fraction of the space under the next beam. */
  tall: number
}

export interface Aisle {
  x: number
  z0: number
  z1: number
}

export interface Lane {
  dockId: string
  /** Centre and size of the painted staging rectangle. */
  x: number
  z: number
  w: number
  d: number
}

export interface ChargerSpot {
  id: string
  x: number
  z: number
}

export interface InteriorPlan {
  siteId: SiteId
  spec: HallSpec
  doors: Door[]
  rows: RackRow[]
  slots: RackSlot[]
  aisles: Aisle[]
  lanes: Lane[]
  chargers: ChargerSpot[]
  /** z of the cross aisle that links every rack aisle to the doors. */
  crossZ: number
}

/** Small deterministic hash, so the same slots fill and empty every time. */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

const spread = (count: number, from: number, to: number, maxPitch: number) => {
  if (count <= 0) return []
  const pitch = Math.min(maxPitch, (to - from) / count)
  const start = (from + to) / 2 - (pitch * (count - 1)) / 2
  return Array.from({ length: count }, (_, i) => start + i * pitch)
}

/**
 * Where a hall's racking stands: `count` double rows `pitch` apart from `left` (an aisle first), each `bays` bays
 * long from `z0` to `z1`, between the service strip and the right wall (or a cross-dock's staging floor before its
 * side doors), from near the back wall to the cross aisle; its steel from `x0` to `x1`.
 */
export function rackBlock(spec: HallSpec, sideDoors: boolean) {
  const { width: W, depth: D } = spec
  const z1 = D / 2 - STAGING - CROSS_AISLE
  const from = -W / 2 + SERVICE
  const to = W / 2 - (sideDoors ? STAGING + CROSS_AISLE : 1.2)
  const double = RACK.depth * 2 + RACK.flue
  const pitch = double + RACK.aisle
  const count = Math.max(1, Math.floor((to - from - RACK.aisle) / pitch))
  const bays = Math.max(1, Math.floor((z1 - (-D / 2 + 1.4)) / RACK.bay))
  const left = (from + to) / 2 - (count * pitch + RACK.aisle) / 2
  return { double, pitch, count, bays, left, z0: z1 - bays * RACK.bay, z1, x0: left + RACK.aisle, x1: left + count * pitch }
}

/**
 * Lays a hall out for a site. `docks` and `chargers` are the site's own, so
 * every door and charger indoors is one the rest of the system knows by id.
 */
export function planInterior(siteId: SiteId, docks: { id: string; label: string; heading: number }[], chargers: { id: string }[]): InteriorPlan {
  const spec = HALLS[SITES[siteId].style]
  const { width: W, depth: D } = spec
  const front = docks.filter((d) => d.heading === 0)
  const side = docks.filter((d) => d.heading !== 0)

  // Doors: the front wall, clear of the service strip; a cross-dock's outbound doors on the right wall.
  const frontX = spread(front.length, -W / 2 + SERVICE + 3, W / 2 - (side.length ? STAGING + 4 : 4), 13)
  const sideZ = spread(side.length, -D / 2 + 5, D / 2 - STAGING - 4, 9)
  const doors: Door[] = [
    ...front.map((d, i): Door => ({ dockId: d.id, label: d.label, x: frontX[i], z: D / 2, wall: 'front' })),
    ...side.map((d, i): Door => ({ dockId: d.id, label: d.label, x: W / 2, z: sideZ[side.length - 1 - i], wall: 'side' })),
  ]
  const lanes: Lane[] = doors.map((d) =>
    d.wall === 'front' ? { dockId: d.dockId, x: d.x, z: D / 2 - 1 - (STAGING - 2) / 2, w: 3.6, d: STAGING - 2 } : { dockId: d.dockId, x: W / 2 - 1 - (STAGING - 2) / 2, z: d.z, w: STAGING - 2, d: 3.6 },
  )

  // Racking: double rows running away from the doors, an aisle either side of each.
  const crossZ = D / 2 - STAGING - CROSS_AISLE / 2
  const { double, pitch, count, bays, left, z0: rz0, z1: rz1 } = rackBlock(spec, side.length > 0)

  const rows: RackRow[] = []
  const aisles: Aisle[] = []
  const slots: RackSlot[] = []
  for (let k = 0; k <= count; k++) aisles.push({ x: left + RACK.aisle / 2 + k * pitch, z0: rz0, z1: rz1 })
  for (let k = 0; k < count; k++) {
    const centre = left + RACK.aisle + double / 2 + k * pitch
    for (const face of [-1, 1] as const) {
      const row = rows.length
      const x = centre + (face * (RACK.depth + RACK.flue)) / 2
      rows.push({ x, z0: rz0, z1: rz1, bays, face })
      for (let b = 0; b < bays; b++) {
        for (let level = 0; level < spec.levels; level++) {
          for (const half of [-1, 1]) {
            const n = (((row * 97 + b) * 13 + level) * 2 + (half + 1) / 2) * 1.0001 + SITES[siteId].origin[0]
            slots.push({
              x,
              y: RACK.first + level * RACK.level + 0.07,
              z: rz0 + (b + 0.5) * RACK.bay + half * 0.64,
              row,
              level,
              share: (k + 0.5) / count,
              rank: hash(n),
              tall: 0.62 + hash(n + 0.5) * 0.3,
            })
          }
        }
      }
    }
  }

  // Chargers stand along the left wall, forklifts parked nose-out beside them.
  const chargerZ = spread(chargers.length, D / 2 - STAGING - 2 - chargers.length * 2.6, D / 2 - STAGING - 2, 2.6)
  const spots: ChargerSpot[] = chargers.map((c, i) => ({ id: c.id, x: -W / 2 + 1.1, z: chargerZ[i] }))

  return { siteId, spec, doors, rows, slots, aisles, lanes, chargers: spots, crossZ }
}

/** Which product owns which stretch of racking: shares of the hall in proportion to the units held, as running totals from 0 to 1. */
export function stockZones<T extends { units: number }>(inventory: readonly T[]) {
  const total = inventory.reduce((a, i) => a + i.units, 0) || 1
  let edge = 0
  return inventory.map((item) => ({ upTo: (edge += item.units / total), item }))
}

/** The zone a slot's share of the hall falls in; none when no product is known (a backend may report only ones this build cannot draw). */
export const zoneAt = <Z extends { upTo: number }>(zones: readonly Z[], share: number): Z | undefined => zones.find((z) => share <= z.upTo) ?? zones[zones.length - 1]

/**
 * How many slots a zone shows as full. A product running low leaves its racks
 * visibly thin; otherwise the hall is as full as the site is.
 */
export const zoneFill = (siteFill: number, low: boolean) => Math.max(0, Math.min(0.97, siteFill * (low ? 0.36 : 1.1)))
