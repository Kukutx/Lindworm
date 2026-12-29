import type { Hall } from '../../../domain'
import { hallFrame as frameHall, siteFrame as frameSite } from '../../../scene/camera'
import { SITES, TRUCK } from '../data/sites'
import { world } from '../sim/world'
import type { SiteId } from '../types'
import { HALLS, WALL, hallBounds, rackBlock, rackHeight, type HallSpec } from './interior/plan'

/**
 * A charger and the forklift resting on it, from the charger's point: world.ts parks the forklift 2.5 m out
 * along +z, forks first, its body 1.12 m behind that point and its forks' tips 2.26 m ahead (models.ts). So
 * 0.6 m to each side, from the charger's back (0.3 m) to 4.76 m out, and 2.45 m tall.
 */
const ON_CHARGER = { side: 0.6, back: -0.3, front: 2.5 + 2.26, height: 2.45 }

type Bay = { x: number; z: number; heading: number }
type At = { x: number; z: number }

/**
 * What a phone's home view of a yard keeps in sight beside the building, as points [x, z, y]: the trucks at its bays
 * and the forklifts on their chargers, wherever they are. With `lens`, where the view comes close enough for the
 * lens to enlarge its front, each truck whole: its wheels and its sides as well as its roof.
 */
export function standing(bays: readonly Bay[], chargers: readonly At[], lens: boolean) {
  const points: number[][] = []
  const half = TRUCK.length / 2
  const [across, heights] = lens ? [[-TRUCK.width / 2, TRUCK.width / 2], [0, TRUCK.height]] : [[0], [TRUCK.height]]
  for (const b of bays)
    for (const end of [-1, 1])
      for (const by of across)
        for (const y of heights) {
          const [sin, cos] = [Math.sin(b.heading), Math.cos(b.heading)]
          points.push([b.x + end * half * sin + by * cos, b.z + end * half * cos - by * sin, y])
        }
  const { side, back, front, height } = ON_CHARGER
  for (const c of chargers) for (const dx of [-side, side]) for (const dz of [back, front]) points.push([c.x + dx, c.z + dz, height])
  return points
}

/** The same for a site as it stands in the world. */
export const framing = (id: SiteId, lens: boolean) =>
  standing(
    world.docks.filter((d) => d.siteId === id),
    world.chargers.filter((c) => c.siteId === id),
    lens,
  )

/**
 * What a hall's view keeps clear of the panels, as boxes: the floor and its walls to the top of their cap, and the
 * racking's block to the top of its uprights. And where the view may be held over it (`hallBounds`).
 */
export function hallFrom(spec: HallSpec, sideDoors: boolean): Hall {
  const out = WALL.t / 2 + 0.02
  const racks = rackBlock(spec, sideDoors)
  const box = (x0: number, x1: number, z0: number, z1: number, top: number) => [x0, x1].flatMap((x) => [z0, z1].flatMap((z) => [0, top].map((y) => [x, z, y] as const)))
  return {
    width: spec.width,
    depth: spec.depth,
    bounds: hallBounds(spec, sideDoors),
    shapes: [box(-spec.width / 2 - out, spec.width / 2 + out, -spec.depth / 2 - out, spec.depth / 2 + out, WALL.h + WALL.cap), box(racks.x0, racks.x1, racks.z0, racks.z1, rackHeight(spec.levels))],
  }
}

/** The hall of a site as its doors stand. */
export const hallOf = (id: SiteId) =>
  hallFrom(
    HALLS[SITES[id].style],
    world.docks.some((d) => d.siteId === id && d.heading !== 0),
  )

/** A site's home view with these bays and chargers in it. */
export const siteFrame = (site: Parameters<typeof frameSite>[0], bays: readonly Bay[], chargers: readonly At[] = []) => frameSite(site, (lens) => standing(bays, chargers, lens))

/** A hall framed whole, from its plan. */
export const hallFrame = (spec: HallSpec, { sideDoors = false, ...drawn }: { sideDoors?: boolean } & Parameters<typeof frameHall>[1] = {}) => frameHall(hallFrom(spec, sideDoors), drawn)

/** Where the view of the whole city looks from, and the metres of it along the screen. */
export const OVERVIEW = { x: 0, z: 84, across: 400, down: 250 }
