import { has } from '../app/config'
import { CONTROLS_BELOW, KPI_COLUMN_BELOW, OPS_ON_TRACKER_BELOW, PHONE_CONTROLS_WIDE, PHONE_PEEK, PHONE_SHEET, TOP_BAR, inPhoneLayout, phoneLift, phoneTop, uiScale } from '../app/layout'
import { SITES, SITE_ORDER, TRUCK } from '../data/sites'
import type { EntityRef, SiteId } from '../types'
import { declutter } from './declutter'
import { HALLS, type HallSpec } from './interior/plan'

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

/** A part of the window, in px from its top left corner. */
interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** Points (x, z and height, in metres) as metres along the screen at a heading: across it, and down it (height lifts them). */
function alongScreen(points: readonly (readonly number[])[], az: number) {
  const [sin, cos] = [Math.sin(az), Math.cos(az)]
  return {
    across: points.map(([x, z]) => x * cos - z * sin),
    down: points.map(([x, z, y]) => (x * sin + z * cos) * Math.sin(ELEVATION) - y * Math.cos(ELEVATION)),
  }
}
const span = (v: number[]) => Math.max(1, Math.max(...v) - Math.min(...v))
const mid = (v: number[]) => (Math.max(...v) + Math.min(...v)) / 2

/** The ground point at `across` and `down` metres along the screen at a heading: the inverse of `alongScreen` on the ground. */
function onGround(across: number, down: number, az: number) {
  const t = down / Math.sin(ELEVATION)
  return { x: across * Math.cos(az) + t * Math.sin(az), z: -across * Math.sin(az) + t * Math.cos(az) }
}

/**
 * Where to look from and how close, so that `points` (x, z and height, in metres) fill `box`: `room` px
 * stay clear across and up it, `low` px move their middle down from the box's own, and no closer than
 * `most` px per metre.
 */
function fitIn(points: readonly (readonly number[])[], az: number, box: Box, room: { across: number; up: number }, low: number, most: number) {
  const w = window.innerWidth
  const h = window.innerHeight
  const { across, down } = alongScreen(points, az)
  const px = Math.max(ZOOM_MIN * frameScale(w, h), Math.min((box.right - box.left - room.across) / span(across), (box.bottom - box.top - room.up) / span(down), most))
  const right = (box.left + box.right) / 2 - w / 2
  const below = (box.top + box.bottom) / 2 + low - h / 2
  return { ...onGround(mid(across) - right / px, mid(down) - below / px, az), zoom: px / frameScale(w, h), az }
}

/** On a phone: the width the camera controls take beside the strip above the open sheet; none where they make way, or are not drawn. */
const controlsBeside = () => (has('controls') && window.innerHeight >= CONTROLS_BELOW ? PHONE_CONTROLS_WIDE : 0)

/**
 * On a phone, the part of the screen the panels leave: under the top panels and above the
 * sheet, collapsed or `open`; with it open, left of the camera controls standing beside it.
 */
export function phoneBox(open: boolean): Box {
  const w = window.innerWidth
  const h = window.innerHeight
  if (!open) return { left: 0, right: w, top: phoneTop(), bottom: h - PHONE_PEEK }
  return { left: 0, right: w - controlsBeside(), top: phoneTop(h), bottom: h * (1 - PHONE_SHEET) }
}

/**
 * On a desktop, the part of the window its panels leave over the scene, as far as the deployment
 * draws them: left of the right-hand column (the camera controls and the card, 410 px from the edge),
 * under the KPI cards where they stand in a row (else the top bar) and above the shipment tracker.
 */
function deskBox(w = window.innerWidth, h = window.innerHeight): Box {
  const ui = uiScale(w, undefined, h)
  const row = has('kpi') && w / ui >= KPI_COLUMN_BELOW
  const top = (row ? 146 : 64) - (has('topbar') ? 0 : TOP_BAR) + 8
  const right = has('detail') || has('controls') ? 410 : 16
  const bottom = has('tracker') ? 26 + 121 + 8 : 16
  return { left: 16 * ui, right: w - right * ui, top: top * ui, bottom: h - bottom * ui }
}

/**
 * Where the network overview looks from, and how close. A phone has no side
 * panels: there it is framed from where the sites' names are, as close as
 * leaves the names room (they stand above their anchors, about 200 px wide),
 * however many sites there are and wherever they stand, above the sheet when
 * it is `open`. A desktop keeps the view as set, zoomed out and moved only as
 * far as brings the sites' cards clear of its panels, as on a short window.
 */
export function overviewFrame(sites: readonly { origin: readonly number[]; labelAt: readonly number[] }[], open = false) {
  const names = sites.map((s) => [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]])
  const w = window.innerWidth
  const h = window.innerHeight
  if (!names.length) return { x: OVERVIEW.x, z: OVERVIEW.z, zoom: overviewZoom(), az: HOME_AZIMUTH }
  const fs = frameScale(w, h)
  // One or two sites are not zoomed in on so far that the view stops being the network's. Above the open
  // sheet the strip is short: the names get the room their pills take (up to some 170 px wide, 39 px over
  // their anchors with the tail), not the collapsed view's more generous margin.
  if (inPhoneLayout()) return fitIn(names, HOME_AZIMUTH, phoneBox(open), open ? { across: 170, up: 48 } : { across: 200, up: 80 }, 20, 0.9 * OVERVIEW_LEAVE * fs)
  const ui = uiScale(w, undefined, h)
  const box = deskBox()
  const { across, down } = alongScreen(names, HOME_AZIMUTH)
  const set = alongScreen([[OVERVIEW.x, OVERVIEW.z, 0]], HOME_AZIMUTH)
  // How near the viewer each anchor is, along the line of sight: the perspective lens shows a nearer one larger.
  const near = names.map(([x, z, y]) => (x * Math.sin(HOME_AZIMUTH) + z * Math.cos(HOME_AZIMUTH)) * Math.cos(ELEVATION) + y * Math.sin(ELEVATION))
  // A site's card stands 8 px over its anchor, centred, some 160 px wide and 55 px tall (index.css), and is
  // lifted clear of the cards below it (declutter, as Overlays does): where they all stand, at a zoom and
  // with the middle of the view at `mid` (across and down the screen, in metres).
  const [cw, ch] = [160 * ui, 55 * ui]
  const extent = (px: number, mid: { across: number; down: number }) => {
    // The lens's distance from the middle, as the rig sets it, and the middle's own nearness.
    const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
    const middle = (mid.down / Math.sin(ELEVATION)) * Math.cos(ELEVATION)
    const cards: Box[] = across.map((a, i) => {
      const k = cam.perspective ? distance / (distance - (near[i] - middle)) : 1
      const [x, y] = [w / 2 + (a - mid.across) * px * k, h / 2 + (down[i] - mid.down) * px * k - 8 * ui]
      return { left: x - cw / 2, right: x + cw / 2, top: y - ch, bottom: y }
    })
    const lifts = declutter(cards)
    return {
      cards,
      left: Math.min(...cards.map((c) => c.left)),
      right: Math.max(...cards.map((c) => c.right)),
      top: Math.min(...cards.map((c, i) => c.top - lifts[i])),
      bottom: Math.max(...cards.map((c) => c.bottom)) + 8 * ui,
    }
  }
  const mid = { across: set.across[0], down: set.down[0] }
  // The view as set, zoomed out only as far as the cards need to fit beside the panels, then moved only as
  // far as brings them clear of the panels: up or down, and across, where a card low enough to reach the
  // operations panel (430 px wide, 26 px in; on the tracker below 1360 px, else at the foot; up to 202 px
  // tall) keeps left of that too. Cards drawn closer together are lifted further, and moving changes what
  // the lens enlarges: a few tries.
  let px = Math.min(w / 400, (h * 0.74) / 250)
  const opsTop = h - ((w / ui < OPS_ON_TRACKER_BELOW ? 157 : 26) + 202) * ui
  for (let i = 0; i < 12; i++) {
    const e = extent(px, mid)
    const fit = Math.min(1, (box.right - box.left) / (e.right - e.left), (box.bottom - box.top) / (e.bottom - e.top))
    if (fit < 1 && px > ZOOM_MIN * fs) {
      px = Math.max(ZOOM_MIN * fs, px * fit * 0.995)
      continue
    }
    const dy = into(e.top, e.bottom, box.top, box.bottom)
    const limits = e.cards.map((c) => (has('operations') && c.bottom + 8 * ui + dy > opsTop ? Math.min(box.right, w - 456 * ui) : box.right))
    const most = Math.min(...e.cards.map((c, j) => limits[j] - c.right))
    const least = Math.max(...e.cards.map((c) => box.left - c.left))
    const dx = least > most ? (least + most) / 2 : Math.max(least, Math.min(most, 0))
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) break
    mid.across -= dx / px
    mid.down -= dy / px
  }
  const move = onGround(mid.across - set.across[0], mid.down - set.down[0], HOME_AZIMUTH)
  return { x: OVERVIEW.x + move.x, z: OVERVIEW.z + move.z, zoom: px / fs, az: HOME_AZIMUTH }
}

/** How far to move a span from `lo` to `hi` so that it lies within `min` to `max`, or is centred on them if it is wider. */
const into = (lo: number, hi: number, min: number, max: number) => (hi - lo > max - min ? (min + max - lo - hi) / 2 : lo < min ? min - lo : hi > max ? max - hi : 0)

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
  return fitIn(points, az, phoneBox(false), { across: 32, up: 32 }, 0, site.zoom * frameScale(w, h))
}

/** Framing is tuned for 1440 x 900; tall, narrow views borrow some height. See `cam.scale`. */
export const frameScale = (width: number, height: number) => Math.max(width / 1440, Math.min(height / 900, width / 1000))

/**
 * Where the middle of the room the panels leave stands from the middle of the screen, as ground
 * metres at a zoom of 1 (fewer as the view zooms in): `side` towards the screen's right, `up`
 * towards the viewer. A goal that holds one shows what it frames that far left and up the screen.
 */
export interface Hold {
  side: number
  up: number
}
export const NO_HOLD: Hold = { side: 0, up: 0 }

/** A hold on the ground, at a zoom and heading (by default those the view is going to). */
export function holdAt(hold: Hold, zoom = cam.gzoom, az = cam.gaz): [number, number] {
  const side = hold.side / zoom
  const up = hold.up / zoom
  return [Math.cos(az) * side + Math.sin(az) * up, -Math.sin(az) * side + Math.cos(az) * up]
}

/**
 * A desktop's: what is framed stands left of the right-hand card, where one is drawn.
 * The scale comes from the window: a link's pick lands before the first frame sets `cam.scale`.
 */
export function deskHold(w = window.innerWidth, h = window.innerHeight): Hold {
  return { side: has('detail') ? (170 * uiScale(w, undefined, h)) / frameScale(w, h) : 0, up: 0 }
}

/**
 * A phone's with the sheet open: what is framed stands in the middle of the strip above it, left
 * of the camera controls beside it; with `above`, how far its name pill rises above it in px,
 * lower where the strip is short, so the pill clears the top panels (`phoneLift`).
 */
export function sheetHold(above = 0): Hold {
  const w = window.innerWidth
  const h = window.innerHeight
  const fs = frameScale(w, h)
  return { side: controlsBeside() / 2 / fs, up: phoneLift(h, above) / (fs * Math.sin(ELEVATION)) }
}

/** The name pill over a pick: 7 px over its anchor, 0.25 m over the pick, and 24 px tall (Marker, index.css). */
const PILL = 7 + 24

/** How far the name pill of a pick `height` metres tall (from the ground) rises above where it stands, in px, at a zoom. */
export const pillAbove = (height: number, zoom = cam.gzoom) => (height + 0.25) * Math.cos(ELEVATION) * zoom * frameScale(window.innerWidth, window.innerHeight) + PILL

/**
 * On a desktop, the room left and right of where a pick is framed, as far as the box its panels
 * leave, in px of the 1440 design; for a window `w` by `h`.
 */
function roomBeside(w: number, h: number): [number, number] {
  const fs = frameScale(w, h)
  const box = deskBox(w, h)
  const middle = w / 2 - deskHold(w, h).side * fs
  return [(middle - box.left) / fs, (box.right - middle) / fs]
}

/**
 * The view on stepping into a hall: its middle, 3 m towards the doors, at the heading the yard
 * opens at, as close as the 1440 x 900 design shows the whole floor. A smaller desktop window
 * shows it smaller, so that it takes the same share of the room beside the right-hand card as
 * there, rather than lying under the card.
 */
export function hallFrame(spec: HallSpec) {
  const design = Math.min((1440 * 0.6) / spec.width, (900 * 0.74) / spec.depth)
  let share = 1
  if (!inPhoneLayout()) {
    const [left, right] = roomBeside(window.innerWidth, window.innerHeight)
    const [l0, r0] = roomBeside(1440, 900)
    share = Math.max(0.2, Math.min(1, left / l0, right / r0))
  }
  return { x: INDOOR.x, z: INDOOR.z + 3, zoom: design * share, az: HOME_AZIMUTH }
}

/** A hall's entry view, by its site's building style. */
export const hallFrameOf = (style: keyof typeof HALLS) => hallFrame(HALLS[style])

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
  /**
   * What the goal holds for the panels (see `Hold`): what is framed, or else what was in view,
   * stands that far from the screen's middle. Turning keeps that point where it is, and a
   * change of the window or of the sheet moves the goal by the difference.
   */
  hold: NO_HOLD,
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
 * Indoors the view stays over the hall. What is held over it is the middle of the room the
 * panels leave (`hold`), not the screen's: on a phone the point seen above the open sheet, on a
 * desktop the point left of the right-hand card. So a pick by a wall is framed there as anywhere else.
 */
export function holdInHall(hold = cam.hold) {
  const b = cam.bounds
  if (!b) return
  cam.gzoom = Math.max(b.zoomMin, cam.gzoom)
  const [lx, lz] = holdAt(hold)
  cam.gx = lx + Math.max(b.x0, Math.min(b.x1, cam.gx - lx))
  cam.gz = lz + Math.max(b.z0, Math.min(b.z1, cam.gz - lz))
}

/**
 * The site whose yard is in view, if one is near enough. It is measured from the point
 * seen in the middle of the room the panels leave, which stands off the camera's centre
 * by the hold.
 */
export function siteInView(hold = cam.hold): SiteId | null {
  // As the camera stands now, mid-turn included.
  const [lx, lz] = holdAt(hold, cam.zoom, cam.az)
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

/** Turns the view about the middle of the room the panels leave, where a pick is framed, not about the screen's. */
export const rotateBy = (angle: number) => {
  const [ax, az] = holdAt(cam.hold)
  cam.gaz += angle
  const [bx, bz] = holdAt(cam.hold)
  cam.gx += bx - ax
  cam.gz += bz - az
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
