import { PHONE_PEEK, PHONE_TOP, inPhoneLayout, phoneLift, uiScale } from '../app/layout'
import { SITES, SITE_ORDER, TRUCK } from '../data/sites'
import type { EntityRef, SiteId } from '../types'

/** Isometric rig constants. Elevation is fixed so the scene can never flip. */
export const ELEVATION = (33 * Math.PI) / 180
export const HOME_AZIMUTH = (52 * Math.PI) / 180
/** Field of view of the perspective lens: narrow, so depth is felt without distorting the yard. */
export const FOV = 15
export const ZOOM_MIN = 1.5
export const ZOOM_MAX = 70
/** Zoomed in past this, the network view gives way to the site nearest the middle (see CameraRig). */
export const OVERVIEW_LEAVE = 7.5
export const OVERVIEW = { x: 0, z: 84, zoom: 4.3 }
/**
 * Where a building's interior is drawn: its own patch of ground, far from the
 * yard, so the two never share a frame.
 */
export const INDOOR = { x: 0, z: -6000 }

/**
 * Zoom that fits all five sites between the panels, whatever the window shape.
 * The network spans roughly 400 m across and 250 m up the screen at home azimuth.
 */
export function overviewZoom() {
  const w = window.innerWidth
  const h = window.innerHeight
  return Math.min(w / 400, (h * 0.74) / 250) / cam.scale
}

/**
 * On a phone: where to look from and how close, so that `points` (x, z and
 * height, in metres) fill the strip between the top panels and the collapsed
 * sheet. `room` px stay clear across and up the strip; `low` px move the
 * middle down from the strip's own; no closer than `most` px per metre.
 */
function fitPhone(points: readonly (readonly number[])[], az: number, room: { across: number; up: number }, low: number, most: number) {
  const w = window.innerWidth
  const h = window.innerHeight
  const [sin, cos] = [Math.sin(az), Math.cos(az)]
  // Each point in metres along the screen: across it, and down it (height lifts it).
  const across = points.map(([x, z]) => x * cos - z * sin)
  const down = points.map(([x, z, y]) => (x * sin + z * cos) * Math.sin(ELEVATION) - y * Math.cos(ELEVATION))
  const span = (v: number[]) => Math.max(1, Math.max(...v) - Math.min(...v))
  const mid = (v: number[]) => (Math.max(...v) + Math.min(...v)) / 2
  const px = Math.max(ZOOM_MIN * frameScale(w, h), Math.min((w - room.across) / span(across), (h - PHONE_TOP - PHONE_PEEK - room.up) / span(down), most))
  const below = (PHONE_TOP + h - PHONE_PEEK) / 2 + low - h / 2
  const a = mid(across)
  const t = (mid(down) - below / px) / Math.sin(ELEVATION)
  return { x: a * cos + t * sin, z: -a * sin + t * cos, zoom: px / frameScale(w, h), az }
}

/**
 * Where the network overview looks from, and how close. A phone has no side
 * panels: there it is framed from where the sites' names are, as close as
 * leaves the names room (they stand above their anchors, about 200 px wide),
 * however many sites there are and wherever they stand.
 */
export function overviewFrame(sites: readonly { origin: readonly number[]; labelAt: readonly number[] }[]) {
  if (!inPhoneLayout() || !sites.length) return { x: OVERVIEW.x, z: OVERVIEW.z, zoom: overviewZoom(), az: HOME_AZIMUTH }
  const names = sites.map((s) => [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]])
  // One or two sites are not zoomed in on so far that the view stops being the network's.
  return fitPhone(names, HOME_AZIMUTH, { across: 200, up: 80 }, 20, 0.9 * OVERVIEW_LEAVE * frameScale(window.innerWidth, window.innerHeight))
}

interface Framed {
  origin: readonly number[]
  focus: readonly number[]
  zoom: number
  turn?: number
  bounds: { c: readonly number[]; s: readonly number[] }
}


/**
 * A charger and the forklift resting on it, from the charger's point: world.ts parks the forklift 2.5 m out
 * along +z, forks first, its body 1.12 m behind that point and its forks' tips 2.26 m ahead (models.ts). So
 * 0.6 m to each side, from the charger's back (0.3 m) to 4.76 m out, and 2.45 m tall.
 */
const ON_CHARGER = { side: 0.6, back: -0.3, front: 2.5 + 2.26, height: 2.45 }

/**
 * A site's home view. The desktop's is set by hand, leaving room for its side
 * panels; a phone frames the building, the trucks at its bays and the forklifts
 * on their chargers, wherever they are, and comes no closer than the desktop does.
 */
export function siteFrame(site: Framed, bays: readonly { x: number; z: number; heading: number }[], chargers: readonly { x: number; z: number }[] = []) {
  const az = HOME_AZIMUTH + (site.turn ?? 0)
  const w = window.innerWidth
  const h = window.innerHeight
  if (!inPhoneLayout()) return { x: site.origin[0] + site.focus[0], z: site.origin[1] + site.focus[1], zoom: site.zoom, az }
  const { c, s } = site.bounds
  const points: number[][] = []
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) for (const y of [0, c[1] + s[1] / 2]) points.push([site.origin[0] + c[0] + (dx * s[0]) / 2, site.origin[1] + c[2] + (dz * s[2]) / 2, y])
  const half = TRUCK.length / 2
  for (const b of bays) for (const end of [-1, 1]) points.push([b.x + end * half * Math.sin(b.heading), b.z + end * half * Math.cos(b.heading), TRUCK.height])
  const { side, back, front, height } = ON_CHARGER
  for (const c of chargers) for (const dx of [-side, side]) for (const dz of [back, front]) points.push([c.x + dx, c.z + dz, height])
  return fitPhone(points, az, { across: 32, up: 32 }, 0, site.zoom * frameScale(w, h))
}

/** Framing is tuned for 1440 x 900; tall, narrow views borrow some height. See `cam.scale`. */
export const frameScale = (width: number, height: number) => Math.max(width / 1440, Math.min(height / 900, width / 1000))

/**
 * Camera state lives outside React: the rig eases the live values toward the
 * goals every frame, and UI code just nudges the goals.
 */
export const cam = {
  x: 25.5,
  z: -11.5,
  // opens a touch wide and settles in
  zoom: 23.2,
  az: HOME_AZIMUTH,
  gx: 25.5,
  gz: -11.5,
  gzoom: 27.6,
  gaz: HOME_AZIMUTH,
  follow: null as EntityRef | null,
  /** Viewport width / 1440, so framing is identical on any screen. */
  scale: 1,
  dragging: false,
  /** performance.now() of the last pan/rotate release, to tell drags from clicks. */
  dragEndedAt: 0,
  /** Which lens is live, and where the four screen corners meet the ground (x,z pairs). */
  perspective: true,
  corners: new Float32Array(8),
  /** While indoors: the rectangle the view may pan within, and the furthest it may zoom out. */
  bounds: null as { x0: number; x1: number; z0: number; z1: number; zoomMin: number } | null,
}

/**
 * Ground offset that centres a point in the part of the view the right-hand
 * panel leaves free, rather than half underneath it. On a phone the details
 * open in a sheet over the lower part of the screen, but only for a selection
 * (`selected`): the point then sits in the strip above the sheet.
 */
export function panelShift(zoom = cam.gzoom, selected = true): [number, number] {
  if (inPhoneLayout()) return selected ? liftAt(sheetLift(), zoom) : [0, 0]
  const d = (170 * uiScale(window.innerWidth, undefined, window.innerHeight)) / (zoom * cam.scale)
  return [Math.cos(cam.gaz) * d, -Math.sin(cam.gaz) * d]
}

/**
 * On a phone, how far a point is moved up above the open sheet, on the ground at a
 * zoom of 1 (it shrinks as the view zooms in); 0 on a desktop. The scale comes from
 * the window: a link's selection lands before the first frame sets `cam.scale`.
 */
export function sheetLift(): number {
  if (!inPhoneLayout()) return 0
  return phoneLift(window.innerHeight) / (frameScale(window.innerWidth, window.innerHeight) * Math.sin(ELEVATION))
}

/** A lift of that size on the ground, at a zoom and heading (by default those the view is going to): towards the viewer moves a point up the screen. */
export function liftAt(lift: number, zoom = cam.gzoom, az = cam.gaz): [number, number] {
  if (!lift) return [0, 0]
  const d = lift / zoom
  return [Math.sin(az) * d, Math.cos(az) * d]
}

/**
 * Indoors the view stays over the hall. What is held over it is the middle of the part of
 * the view the panels leave free, not the screen's: on a phone the point seen above the
 * sheet (`lift`, the lift the goal holds), on a desktop the point left of the right-hand
 * panel. So a pick by a wall is framed there as anywhere else.
 */
export function holdInHall(lift: number) {
  const b = cam.bounds
  if (!b) return
  cam.gzoom = Math.max(b.zoomMin, cam.gzoom)
  const [lx, lz] = inPhoneLayout() ? liftAt(lift) : panelShift()
  cam.gx = lx + Math.max(b.x0, Math.min(b.x1, cam.gx - lx))
  cam.gz = lz + Math.max(b.z0, Math.min(b.z1, cam.gz - lz))
}

/**
 * The site whose yard is in view, if one is near enough. It is measured from the point
 * seen in the middle, which with the goal lifted above a phone's sheet stands short of
 * the camera's centre by the lift.
 */
export function siteInView(lift: number): SiteId | null {
  // As the camera stands now, mid-turn included.
  const [lx, lz] = liftAt(lift, cam.zoom, cam.az)
  const x = cam.x - lx
  const z = cam.z - lz
  let best: SiteId | null = null
  let bestD = 58
  for (const id of SITE_ORDER) {
    const s = SITES[id]
    const d = Math.hypot(s.origin[0] - x, (s.origin[1] - z) * 1.1)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

export function flyTo(x: number, z: number, zoom?: number, az?: number) {
  cam.gx = x
  cam.gz = z
  if (zoom !== undefined) cam.gzoom = zoom
  if (az !== undefined) {
    // take the short way round
    let d = (az - cam.gaz) % (Math.PI * 2)
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    cam.gaz += d
  }
}

export const zoomBy = (factor: number) => {
  cam.gzoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.gzoom * factor))
}

export const rotateBy = (angle: number) => {
  cam.gaz += angle
}

/** Drag-pan by a screen-space delta in CSS pixels. */
export function panBy(dx: number, dy: number) {
  const z = cam.zoom * cam.scale
  const rightX = Math.cos(cam.az)
  const rightZ = -Math.sin(cam.az)
  const fwdX = -Math.sin(cam.az)
  const fwdZ = -Math.cos(cam.az)
  const mx = -dx / z
  const mz = dy / (z * Math.sin(ELEVATION))
  cam.gx = cam.x = cam.x + rightX * mx + fwdX * mz
  cam.gz = cam.z = cam.z + rightZ * mx + fwdZ * mz
}
