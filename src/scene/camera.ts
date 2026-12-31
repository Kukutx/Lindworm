import { config, has } from '../app/config'
import { CONTROLS_BELOW, DESK_RIGHT, KPI_COLUMN_BELOW, OPS_ON_TRACKER_BELOW, PHONE_CONTROLS_WIDE, PHONE_PEEK, PHONE_SHEET, SIDE_SHEET, TOP_BAR, TRACKER_UNDER_BELOW, deskSizes, inPhoneLayout, inSideSheet, phoneControls, phoneLift, phoneTop, phoneTopFoot, sideLift, sideRoomRight, sideStripRight, sideTop, sideWidth, touchScreen, uiScale } from '../app/layout'
import { domain, type Hall, type Ref } from '../domain'
import { declutter } from './declutter'
import type { PlateSize } from './plates'

/** Isometric rig constants. Elevation is fixed so the scene can never flip. */
export const ELEVATION = (33 * Math.PI) / 180
export const HOME_AZIMUTH = (52 * Math.PI) / 180
/** Field of view of the perspective lens: narrow, so depth is felt without distorting the yard. */
export const FOV = 15
/** As far out as a view goes of a network no larger than most; a larger one's goes on until all of it is in view (`zoomMin`). */
export const ZOOM_MIN = 1.5
export const ZOOM_MAX = 70
/** Zoomed in past this, the network view gives way to the site nearest the middle (see CameraRig). */
export const OVERVIEW_LEAVE = 7.5
/** What the zoom limits above and the plates' (Overlays) are set for: a network this large, in metres along the screen. */
const NETWORK = { across: 400, down: 250 }
/** How much closer than that the view of this domain's whole network stands: 1 for a network of that size, 4 for one a quarter of it. */
export const networkScale = () => Math.min(NETWORK.across / domain().network.across, NETWORK.down / domain().network.down)
/** How far out the view goes, in px per metre at the design's size: a town is seen whole as a yard is, on a phone too. */
export const zoomMin = () => Math.min(ZOOM_MIN, 0.6 * Math.min(1440 / domain().network.across, 666 / domain().network.down), networkScale() < 1 ? overviewZoom() : Infinity)
/**
 * Where a building's interior is drawn: its own patch of ground, far from the
 * yard, so the two never share a frame.
 */
export const INDOOR = { x: 0, z: -6000 }

/**
 * Zoom that fits every site between the panels, whatever the window shape.
 */
export function overviewZoom() {
  const w = window.innerWidth
  const h = window.innerHeight
  const { across, down } = domain().network
  return Math.min(w / across, (h * 0.74) / down) / cam.scale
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
/** The corners of a site's box: x, z and height, on the ground and at its top. */
const cornersOf = (origin: readonly number[], { c, s }: { c: readonly number[]; s: readonly number[] }) =>
  [-1, 1].flatMap((dx) => [-1, 1].flatMap((dz) => [0, c[1] + s[1] / 2].map((y) => [origin[0] + c[0] + (dx * s[0]) / 2, origin[1] + c[2] + (dz * s[2]) / 2, y])))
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
function fitIn(points: readonly (readonly number[])[], az: number, box: Box, room: { across: number; up: number }, low: number, most: number, lens = false) {
  const w = window.innerWidth
  const h = window.innerHeight
  const { across, down } = alongScreen(points, az)
  const least = zoomMin() * frameScale(w, h)
  const [wide, tall] = [box.right - box.left - room.across, box.bottom - box.top - room.up]
  let px = Math.max(least, Math.min(wide / span(across), tall / span(down), most))
  const [cx, cy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2 + low]
  // The screen's middle, along the screen at the ground.
  let at = { across: mid(across) - (cx - w / 2) / px, down: mid(down) - (cy - h / 2) / px }
  if (lens && cam.perspective) {
    // Through the rig's lens what is nearer the viewer is drawn larger, the more so the closer the view: the points as
    // drawn are fitted, zoomed out and moved a few times, each from the last.
    const [sinE, cosE] = [Math.sin(ELEVATION), Math.cos(ELEVATION)]
    for (let i = 0; i < 16; i++) {
      const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
      const xs: number[] = []
      const ys: number[] = []
      points.forEach(([, , y = 0], k) => {
        const near = ((down[k] + y * cosE) / sinE - at.down / sinE) * cosE + y * sinE
        const s = distance / (distance - near)
        xs.push(w / 2 + (across[k] - at.across) * px * s)
        ys.push(h / 2 + (down[k] - at.down) * px * s)
      })
      const next = Math.max(least, Math.min(px * Math.min(wide / span(xs), tall / span(ys)), most))
      at = { across: at.across + (mid(xs) - cx) / px, down: at.down + (mid(ys) - cy) / px }
      const done = Math.abs(next - px) < 1e-6 * px && Math.abs(mid(xs) - cx) < 0.01 && Math.abs(mid(ys) - cy) < 0.01
      px = next
      if (done) break
    }
  }
  return { ...onGround(at.across, at.down, az), zoom: px / frameScale(w, h), az }
}

/** On a phone: the width the camera controls take beside the strip above the open sheet; none where they make way, or are not drawn. */
const controlsBeside = () => (has('controls') && window.innerHeight >= CONTROLS_BELOW ? PHONE_CONTROLS_WIDE : 0)

/**
 * On a phone, the part of the screen the panels leave: under the top panels and above the
 * sheet, collapsed or `open`; with it open, left of the camera controls standing beside it.
 * Beside a side sheet, open or collapsed, left of it and under the top panels, down to the foot:
 * the room it takes when open is kept for it, so the view does not move as it opens and collapses.
 */
export function phoneBox(open: boolean): Box {
  const w = window.innerWidth
  const h = window.innerHeight
  if (inSideSheet()) return { left: 0, right: sideRoomRight(w), top: phoneTop(), bottom: h }
  if (!open) return { left: 0, right: w, top: phoneTop(), bottom: h - PHONE_PEEK }
  return { left: 0, right: w - controlsBeside(), top: phoneTop(h), bottom: h * (1 - PHONE_SHEET) }
}

/**
 * On a desktop, the part of the window its panels leave over the scene, as far as the deployment
 * draws them: left of the right-hand column (the camera controls and the card, 410 px from the edge;
 * 423 on a touch screen, whose controls are 50 px wide; without the card, the controls alone at the
 * edge, 26 px in, with 8 px to keep clear), under the KPI cards where they stand in a row (else the
 * top bar) and above the shipment tracker.
 */
function deskBox(w = window.innerWidth, h = window.innerHeight): Box {
  const ui = uiScale(w, undefined, h)
  const row = has('kpi') && w / ui >= KPI_COLUMN_BELOW
  const top = (row ? 146 : 64) - (has('topbar') ? 0 : TOP_BAR) + 8
  const rail = touchScreen() ? 50 : 37
  const right = has('detail') ? 410 + (has('controls') ? rail - 37 : 0) : has('controls') ? 26 + rail + 8 : 16
  const bottom = has('tracker') ? 26 + 121 + 8 : 16
  return { left: 16 * ui, right: w - right * ui, top: top * ui, bottom: h - bottom * ui }
}

/**
 * On a desktop, the panels that stand in a corner of that box, as far as the deployment draws them, each
 * with 8 px to keep clear: the KPI cards where they stand in a column (KpiCards: 31 px in, 212 px wide,
 * their foot 300 px down); the operations panel (OpsPanel: 430 px wide and 26 px in from the right; on
 * the tracker below `OPS_ON_TRACKER_BELOW`, else at the foot; up to 202 px tall, 266 on a touch screen,
 * `DESK_SIZES`); and the network map
 * (MiniMap: 31 px in, its foot 157 px up), 210 by 224 px when `mapOpen`, else its 36 px button, drawn
 * where the open map would fit 8 px under the KPI cards or the top bar; inside a hall, the `banner` that leads
 * back out in its place (InsideBanner: 31 px in, its foot 157 px up, as wide and tall as given).
 */
function deskPanels(w = window.innerWidth, h = window.innerHeight, mapOpen = false, banner: { w: number; h: number } | null = null, gap = 8): Box[] {
  const ui = uiScale(w, undefined, h)
  const up = has('topbar') ? 0 : TOP_BAR
  const column = has('kpi') && w / ui < KPI_COLUMN_BELOW
  const panels: Box[] = []
  if (column) panels.push({ left: 0, right: (31 + 212 + gap) * ui, top: 0, bottom: (300 - up + gap) * ui })
  if (has('operations')) panels.push({ left: w - (26 + 430 + gap) * ui, right: w, top: h - ((w / ui < OPS_ON_TRACKER_BELOW ? 157 : 26) + deskSizes().ops + gap) * ui, bottom: h })
  const foot = h / ui - 157
  if (banner) panels.push({ left: 0, right: (31 + banner.w + gap) * ui, top: (foot - banner.h - gap) * ui, bottom: (foot + gap) * ui })
  else if (has('minimap') && foot - 224 >= (has('kpi') ? (column ? 300 : 146) : 64) - up + 8) {
    const [mw, mh] = mapOpen ? [210, 224] : [36, 36]
    panels.push({ left: 0, right: (31 + mw + gap) * ui, top: (foot - mh - gap) * ui, bottom: (foot + gap) * ui })
  }
  return panels
}

/**
 * The least move (across and down the screen, in px) that brings every box in `boxes` within `room` and off
 * every one of `panels`, and how much of them it leaves over the panels (px²): none if any move clears them
 * all, else the least there is. A box lies over a panel for an open range of moves either way, so the least
 * move clear of them all is where the edges of those ranges, or no move at all, meet; how much lies over
 * them changes slope only there and where a box is wholly over a panel. Where the boxes do not fit in
 * `room`, they are centred on it that way.
 */
export function leastMove(boxes: readonly Box[], room: Box, panels: readonly Box[]) {
  const lo = { x: room.left - Math.min(...boxes.map((b) => b.left)), y: room.top - Math.min(...boxes.map((b) => b.top)) }
  const hi = { x: room.right - Math.max(...boxes.map((b) => b.right)), y: room.bottom - Math.max(...boxes.map((b) => b.bottom)) }
  const ends = (least: number, most: number, at: number[]) =>
    least > most ? [(least + most) / 2] : [Math.max(least, Math.min(most, 0)), least, most, ...at.filter((v) => v > least && v < most)]
  const pairs = boxes.flatMap((b) => panels.map((p) => ({ b, p })))
  const xs = ends(lo.x, hi.x, pairs.flatMap(({ b, p }) => [p.left - b.right, p.right - b.left, p.left - b.left, p.right - b.right]))
  const ys = ends(lo.y, hi.y, pairs.flatMap(({ b, p }) => [p.top - b.bottom, p.bottom - b.top, p.top - b.top, p.bottom - b.bottom]))
  const overAt = (x: number, y: number) => {
    let sum = 0
    for (const { b, p } of pairs) {
      const across = Math.min(b.right + x, p.right) - Math.max(b.left + x, p.left)
      const down = Math.min(b.bottom + y, p.bottom) - Math.max(b.top + y, p.top)
      if (across > 1e-6 && down > 1e-6) sum += across * down
    }
    return sum
  }
  let best = { x: 0, y: 0, over: Infinity }
  for (const x of xs)
    for (const y of ys) {
      const over = overAt(x, y)
      if (over < best.over || (over === best.over && x * x + y * y < best.x * best.x + best.y * best.y)) best = { x, y, over }
    }
  return best
}

/** Without a page to measure them on (a test), a site's plate is taken as about as large as the sites' own names draw it. */
const PLATE = { card: { w: 175, h: 55 }, pill: { w: 185, h: 30 } }

/** On a phone, the px a site's name pill keeps clear of what stands at the top, the sheet, the screen's sides and the camera controls. */
const PILL_ROOM = 4

/**
 * Where the network overview looks from, and how close, at a heading (`az`: the home heading, or the one
 * the view has when it is framed again). The sites' plates, as large as `plates` are measured (their live
 * cards on a desktop, their name pills on a phone), stand over their anchors and are lifted clear of one
 * another as the page draws them (declutter). A phone has no side panels: there the view is set from where
 * the sites' names are, as close as leaves the names room, however many sites there are and wherever they
 * stand, above the sheet when it is `open`. A desktop keeps the view as set. Either is then zoomed out and
 * moved only as far as brings the plates clear of its panels: on a desktop the KPI cards, the tracker, the
 * camera controls, the operations panel and the network map where it is open (`mapOpen`); on a phone what
 * stands at the top (the KPI strip, or the top bar where it makes way), the sheet and the camera controls.
 */
export function overviewFrame(
  sites: readonly { origin: readonly number[]; labelAt: readonly number[]; bounds?: { c: readonly number[]; s: readonly number[] } }[],
  open = false, plates?: readonly PlateSize[] | null, mapOpen = false, az = HOME_AZIMUTH) {
  const names = sites.map((s) => [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]])
  const w = window.innerWidth
  const h = window.innerHeight
  const { network } = domain()
  if (!names.length) return { x: network.x, z: network.z, zoom: overviewZoom(), az }
  const fs = frameScale(w, h)
  const phone = inPhoneLayout()
  const ui = phone ? 1 : uiScale(w, undefined, h)
  const { across, down } = alongScreen(names, az)
  // How near the viewer each anchor is, along the line of sight: the perspective lens shows a nearer one larger.
  const near = names.map(([x, z, y]) => (x * Math.sin(az) + z * Math.cos(az)) * Math.cos(ELEVATION) + y * Math.sin(ELEVATION))
  // A phone's pill stands 7 px over its anchor (index.css), a desktop's card 8 px, scaled with the interface.
  const over = phone ? 7 : 8 * ui
  const sizes = names.map((_, i) => plates?.[i] ?? (phone ? PLATE.pill : PLATE.card))
  // Each plate centred over its anchor and lifted clear of those below it (declutter, as Overlays does): where
  // each stands at a zoom and with the middle of the view at `mid` (across and down the screen, in metres), from
  // its top as lifted down to its anchor on a desktop; on a phone down to the pill's foot unlifted, so a lifted
  // pill's line to its site is kept clear too, but not its tail and anchor (they may run under the sheet).
  const place = (px: number, mid: { across: number; down: number }, wide = (i: number) => sizes[i].w) => {
    // The lens's distance from the middle, as the rig sets it, and the middle's own nearness.
    const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
    const middle = (mid.down / Math.sin(ELEVATION)) * Math.cos(ELEVATION)
    const cards: Box[] = across.map((a, i) => {
      const k = cam.perspective ? distance / (distance - (near[i] - middle)) : 1
      const [x, y] = [w / 2 + (a - mid.across) * px * k, h / 2 + (down[i] - mid.down) * px * k - over]
      const [cw, ch] = [wide(i) * ui, sizes[i].h * ui]
      return { left: x - cw / 2, right: x + cw / 2, top: y - ch, bottom: y }
    })
    const lifts = declutter(cards)
    return cards.map((c, i) => ({ ...c, top: c.top - lifts[i], bottom: c.bottom + (phone ? 0 : over) }))
  }
  // Each site's buildings' front: on the ground under its name, as far down the screen as their nearest corner (a
  // phone's network beside a side sheet frames them).
  const fronts = sites.flatMap((s, i) => {
    if (!phone || !s.bounds) return []
    const { c, s: size } = s.bounds
    const corners = [-1, 1].flatMap((dx) => [-1, 1].map((dz) => [s.origin[0] + c[0] + (dx * size[0]) / 2, s.origin[1] + c[2] + (dz * size[2]) / 2, 0]))
    const { x, z } = onGround(across[i], Math.max(...alongScreen(corners, az).down), az)
    return [{ i, at: [x, z, 0] }]
  })
  // The corners of each site, from the ground to its roof.
  const whole = phone ? sites.flatMap(({ origin, bounds }) => (bounds ? cornersOf(origin, bounds) : [])) : []
  // Where they are drawn, as `place` draws the anchors: as wide as the name over them, and from 1 px above to
  // PILL_ROOM px below, so the room's foot keeps them as far above the screen's.
  const placeFronts = (px: number, mid: { across: number; down: number }, wide = (i: number) => sizes[i].w): Box[] => {
    const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
    const middle = (mid.down / Math.sin(ELEVATION)) * Math.cos(ELEVATION)
    const along = alongScreen(
      fronts.map((f) => f.at),
      az,
    )
    return fronts.map(({ i, at: [x, z] }, k) => {
      const lens = cam.perspective ? distance / (distance - ((x * Math.sin(az) + z * Math.cos(az)) * Math.cos(ELEVATION) - middle)) : 1
      const [sx, sy] = [w / 2 + (along.across[k] - mid.across) * px * lens, h / 2 + (along.down[k] - mid.down) * px * lens]
      return { left: sx - (wide(i) * ui) / 2, right: sx + (wide(i) * ui) / 2, top: sy - 1, bottom: sy + PILL_ROOM }
    })
  }
  if (phone) return phoneNetwork(names, az, open, sizes, place, fronts.map((f) => f.at), placeFronts, whole)
  const box = deskBox()
  const panels = deskPanels(w, h, mapOpen)
  const set = alongScreen([[network.x, network.z, 0]], az)
  // The view as set, zoomed out only as far as the cards need to fit beside the panels, then moved the least
  // that brings them clear of the panels. Cards drawn closer together are lifted further, and moving changes
  // what the lens enlarges: a few tries, each a step out or a move.
  const mid = { across: set.across[0], down: set.down[0] }
  let px = Math.min(w / network.across, (h * 0.74) / network.down)
  for (let i = 0; i < 40; i++) {
    const cards = place(px, mid)
    const e = extent(cards)
    const fit = Math.min(1, (box.right - box.left) / (e.right - e.left), (box.bottom - box.top) / (e.bottom - e.top))
    const further = px > zoomMin() * fs
    if (fit < 1 && further) {
      px = Math.max(zoomMin() * fs, px * fit * 0.995)
      continue
    }
    // No move clears every panel: a step further out, and as far out as the view goes, the least left over them.
    const { x, y, over } = leastMove(cards, box, panels)
    if (over > 0 && further) {
      px = Math.max(zoomMin() * fs, px * 0.94)
      continue
    }
    if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) break
    mid.across -= x / px
    mid.down -= y / px
  }
  const move = onGround(mid.across - set.across[0], mid.down - set.down[0], az)
  return { x: network.x + move.x, z: network.z + move.z, zoom: px / fs, az }
}

/** The box round `boxes`. */
const extent = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)),
  right: Math.max(...boxes.map((b) => b.right)),
  top: Math.min(...boxes.map((b) => b.top)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})

/** How much of `boxes` (px²) lies outside `room` or under one of `panels`. */
function hiddenOf(boxes: readonly Box[], room: Box, panels: readonly Box[]) {
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  let sum = 0
  for (const b of boxes) {
    sum += (b.right - b.left) * (b.bottom - b.top) - overlap(b, room)
    for (const p of panels) sum += overlap(b, p)
  }
  return sum
}

/**
 * The network on a phone. First set from where the names' anchors are: as close as leaves the widest pill
 * room, and over the anchors 39 px with the tail; above the open sheet, where the strip is short, no less than
 * 170 px across, and the collapsed view a margin of 200; one or two sites not zoomed in on so far that the view
 * stops being the network's; names as wide as the screen, which cannot all fit whatever the zoom, taken as no
 * more than three fifths of it, which would leave the network too small to read. Then the pills, each as wide as
 * drawn (up to those three fifths), lifted clear of one another, are moved the least that brings them clear of the top
 * panels, the sheet and the camera controls; where they cannot all clear (five pills stacked on a short strip),
 * what is left over is shared between the top and the foot. Zoomed out, by no more than a third, only where
 * that hides less of them.
 */
function phoneNetwork(
  names: number[][],
  az: number,
  open: boolean,
  sizes: readonly PlateSize[],
  place: (px: number, mid: { across: number; down: number }, wide?: (i: number) => number) => Box[],
  fronts: number[][],
  placeFronts: (px: number, mid: { across: number; down: number }, wide?: (i: number) => number) => Box[],
  whole: number[][],
) {
  const w = window.innerWidth
  const h = window.innerHeight
  const fs = frameScale(w, h)
  const box = phoneBox(open)
  const side = inSideSheet()
  const widest = Math.min(Math.max(0, ...sizes.map((s) => s.w)), 0.6 * (box.right - box.left))
  // Beside a side sheet the room is as narrow as above the open one, and as tall as above the collapsed one, and nothing
  // hides the screen's foot: the sites' buildings are framed whole under their names, as the lens draws them (the
  // room's height lets the view come close enough for it to enlarge their front).
  const named = fitIn(side ? [...names, ...fronts] : names, az, box, open || side ? { across: Math.max(170, widest), up: side ? 80 : 48 } : { across: Math.max(200, widest), up: 80 }, 20, 0.9 * OVERVIEW_LEAVE * networkScale() * fs, side)
  // Sites larger than their names (a quarter of a town, a ward block) are framed whole, though it leaves the names more room.
  const all = whole.length ? fitIn(whole, az, box, { across: 16, up: 40 }, 12, named.zoom * fs, true) : named
  const start = all.zoom < named.zoom * 0.98 ? all : named
  const room = side
    ? { left: PILL_ROOM, right: w - SIDE_SHEET.edge - sideWidth(w) - PILL_ROOM, top: phoneTopFoot() + PILL_ROOM, bottom: h - PILL_ROOM }
    : { left: PILL_ROOM, right: w - PILL_ROOM, top: phoneTopFoot(open ? h : Infinity) + PILL_ROOM, bottom: (open ? h * (1 - PHONE_SHEET) : h - PHONE_PEEK) - PILL_ROOM }
  // Beside a side sheet the room the camera controls take open is kept for them collapsed too, so the view stays put.
  const controls = phoneControls(w, h, open || side, has, side)
  const panels = controls ? [{ left: controls.left - PILL_ROOM, right: controls.right, top: controls.top - PILL_ROOM, bottom: controls.bottom + PILL_ROOM }] : []
  // Names wider than three fifths of the screen are taken as that wide here too: drawn wider, they run off it
  // rather than shrink the network (the page caps a pill's width where it can).
  const wide = (i: number) => Math.min(sizes[i].w, 0.6 * w)
  const set = alongScreen([[start.x, start.z, 0]], az)
  const px0 = start.zoom * fs
  // At a zoom, the least move (a few tries: moving changes what the lens enlarges) and what it leaves hidden.
  const settle = (px: number) => {
    const mid = { across: set.across[0], down: set.down[0] }
    // Beside a side sheet the buildings' fronts too: moved for where they fit under the names (the names come first),
    // and counted where they are hidden, so the view zooms out for them.
    const drawn = () => {
      const pills = place(px, mid, wide)
      const all = side ? [...pills, ...placeFronts(px, mid, wide)] : pills
      const fit = Math.max(...all.map((b) => b.bottom)) - Math.min(...all.map((b) => b.top)) <= room.bottom - room.top
      return { all, moved: fit ? all : pills }
    }
    let boxes = drawn()
    for (let i = 0; i < 4; i++) {
      const { x, y } = leastMove(boxes.moved, room, panels)
      if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) break
      mid.across -= x / px
      mid.down -= y / px
      boxes = drawn()
    }
    return { px, mid, hidden: hiddenOf(boxes.all, room, panels) }
  }
  // Out a step at a time while that hides less, by more than a sliver: a smaller network only for a clear gain.
  let best = settle(px0)
  const least = Math.max(zoomMin() * fs, (2 / 3) * px0)
  for (let px = px0 * 0.96; best.hidden > 0 && px >= least; px *= 0.96) {
    const next = settle(px)
    if (next.hidden < best.hidden - 40) best = next
  }
  const { x, z } = onGround(best.mid.across, best.mid.down, az)
  return { x, z, zoom: best.px / fs, az }
}

interface Framed {
  origin: readonly number[]
  focus: readonly number[]
  zoom: number
  turn?: number
  /** Framed whole for the room there is, rather than as a hand set it. */
  fits?: boolean
  /** Never framed whole: a phone looks at the same middle of it. */
  vast?: boolean
  bounds: { c: readonly number[]; s: readonly number[] }
}

/**
 * The home view on a desktop of a site no hand has framed: the whole of it, as the lens draws it, in the room the
 * panels leave, as close as they allow; moved off those that stand in a corner of that room, and where no move clears
 * them, zoomed out as far as it takes, to six tenths. `beside`: px of the layout kept clear on the left, for the
 * storeys to choose from.
 */
function deskFit(points: readonly (readonly number[])[], az: number, most: number, beside: number) {
  const w = window.innerWidth
  const h = window.innerHeight
  const fs = frameScale(w, h)
  const box = deskBox(w, h)
  const room = { ...box, left: Math.max(box.left, beside * uiScale(w, undefined, h)) }
  const panels = deskPanels(w, h)
  const [sinE, cosE] = [Math.sin(ELEVATION), Math.cos(ELEVATION)]
  const { across, down } = alongScreen(points, az)
  const whole = fitIn(points, az, room, { across: 24, up: 24 }, 0, most, true)
  for (let share = 1; share > 0.6; share *= 0.96) {
    const px = whole.zoom * fs * share
    const view = share === 1 ? whole : fitIn(points, az, room, { across: 24, up: 24 }, 0, px, true)
    const set = alongScreen([[view.x, view.z, 0]], az)
    const [mx, my] = [set.across[0], set.down[0]]
    const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
    const drawn = points.map(([, , y = 0], k): Pt => {
      const near = ((down[k] + y * cosE - my) / sinE) * cosE + y * sinE
      const s = cam.perspective ? distance / (distance - near) : 1
      return [w / 2 + (across[k] - mx) * px * s, h / 2 + (down[k] - my) * px * s]
    })
    const move = clearMove([hullOf(drawn)], room, panels, [])
    if (move) return { ...onGround(mx - move[0] / px, my - move[1] / px, az), zoom: px / fs, az }
  }
  return whole
}

/** What the switch between storeys takes at the left of a desktop, in px of the layout. */
const STOREYS = 31 + 42 + 8

/**
 * A site's home view. The desktop's is set by hand, leaving room for the
 * right-hand card (one no hand has set, `fits`, is worked out: `deskFit`); where none is drawn (`ui=none`, `features=-detail`), what it
 * shows in the middle of the room beside the card stands in the middle of the
 * view. A phone frames the place's bounds and what its domain adds to them (`more`: what stands in
 * the yard), wherever it is, and comes no closer than the desktop does.
 */
export function siteFrame(site: Framed, more: (lens: boolean) => number[][] = () => [], storeys = false) {
  const az = HOME_AZIMUTH + (site.turn ?? 0)
  const w = window.innerWidth
  const h = window.innerHeight
  // Of what is too large to be seen whole, a patch about its focus that any room takes in at its own zoom.
  const patch = 200 / site.zoom
  const points = cornersOf(site.origin, site.vast ? { c: [site.focus[0], 0, site.focus[1]], s: [patch, 0, patch] } : site.bounds)
  if (!inPhoneLayout()) {
    if (site.fits) return deskFit(points, az, site.zoom * frameScale(w, h), storeys ? STOREYS : 0)
    const [ax, az0] = holdAt(cardHold(w, h), site.zoom, az)
    const [bx, bz] = holdAt(deskHold(w, h), site.zoom, az)
    return { x: site.origin[0] + site.focus[0] + bx - ax, z: site.origin[1] + site.focus[1] + bz - az0, zoom: site.zoom, az }
  }
  // Beside a side sheet the room is tall enough for a view close enough that the lens enlarges its front: fitted as drawn.
  const lens = inSideSheet()
  points.push(...more(lens))
  return fitIn(points, az, phoneBox(false), { across: 32, up: 32 }, 0, site.zoom * frameScale(w, h), lens)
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

/** The hold of a desktop with the right-hand card: what is framed stands 170 px of the 1440 design left of the screen's middle. */
const cardHold = (w: number, h: number): Hold => ({ side: (170 * uiScale(w, undefined, h)) / frameScale(w, h), up: 0 })

/**
 * A desktop's: what is framed stands left of the right-hand card, where one is drawn.
 * The scale comes from the window: a link's pick lands before the first frame sets `cam.scale`.
 */
export function deskHold(w = window.innerWidth, h = window.innerHeight): Hold {
  return has('detail') ? cardHold(w, h) : NO_HOLD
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

/**
 * A phone's beside a side sheet, open or collapsed: what is framed stands in the middle of the room left of it and
 * under the top panels; with `above`, how far its name pill rises above it in px, lower where that room is short, so
 * the pill clears the top panels (`sideLift`).
 */
export function sideHold(above = 0): Hold {
  const w = window.innerWidth
  const h = window.innerHeight
  const fs = frameScale(w, h)
  return { side: (w - sideRoomRight(w)) / 2 / fs, up: sideLift(h, above) / (fs * Math.sin(ELEVATION)) }
}

/** A phone's for its sheet, `open` or collapsed, with `above` px for a pick's name pill: beside a side sheet `sideHold` either way. */
export function phoneHold(open: boolean, above = 0): Hold {
  if (inSideSheet()) return sideHold(above)
  return open ? sheetHold(above) : NO_HOLD
}

/** The hold of a view framed whole, nothing picked: the desktop's panels; a phone's collapsed sheet, or the side sheet. */
export const restHold = (): Hold => (inPhoneLayout() ? phoneHold(false) : deskHold())

/** The name pill over a pick: 7 px over its anchor, 0.25 m over the pick, and 24 px tall (Marker, index.css). */
const PILL = 7 + 24

/** How far the name pill of a pick `height` metres tall (from the ground) rises above where it stands, in px, at a zoom. */
export const pillAbove = (height: number, zoom = cam.gzoom) => (height + 0.25) * Math.cos(ELEVATION) * zoom * frameScale(window.innerWidth, window.innerHeight) + PILL

/**
 * Whether a pick at the ground point (x, z) stands in the room the panels leave (`phoneBox` for the sheet `open` or
 * not, or the desktop's) once the view has come to its goal, its name pill rising `above` px over it under the top
 * panels, and a pill's height clear of the other sides.
 */
export function inRoom(x: number, z: number, open: boolean, above = PILL) {
  const w = window.innerWidth
  const h = window.innerHeight
  const box = inPhoneLayout() ? phoneBox(open) : deskBox(w, h)
  // By the rig's axes, at the goal: across the screen, and towards the viewer along the ground.
  const px = cam.gzoom * frameScale(w, h)
  const [sin, cos] = [Math.sin(cam.gaz), Math.cos(cam.gaz)]
  const across = (x - cam.gx) * cos - (z - cam.gz) * sin
  const toward = (x - cam.gx) * sin + (z - cam.gz) * cos
  // Through the perspective lens what is nearer the viewer is drawn larger (as `overviewFrame` takes it).
  const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
  const depth = distance - toward * Math.cos(ELEVATION)
  if (cam.perspective && depth <= 0) return false
  const lens = cam.perspective ? distance / depth : 1
  const sx = w / 2 + across * px * lens
  const sy = h / 2 + toward * Math.sin(ELEVATION) * px * lens
  // A pill's height (PILL less the 7 px under it).
  const edge = PILL - 7
  return sx >= box.left + edge && sx <= box.right - edge && sy - above * lens >= box.top && sy <= box.bottom - edge
}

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

/** The px a hall's view keeps clear of the panels drawn over it, as the network's view does. */
const HALL_GAP = 8

/** The banner inside a hall is taken as this wide (px of the 1440 layout) until it is drawn and measured: wider than the sites' own names draw it. */
const BANNER_GUESS = 400

/** A panel's size as drawn, in px of the layout (a phone's own px). */
type Size = { w: number; h: number }

/**
 * On a desktop inside a hall, the panels drawn over the room, each with `HALL_GAP` to keep clear: the top bar (64 px
 * tall); the KPI cards (77 px down, 69 tall, 31 px in: in a row of three 212 px wide and 10 apart, else the column of
 * `deskPanels`); the shipment tracker (31 px in and 26 px up, 860 px wide or 62 px less than the layout, 121 tall);
 * those of `deskPanels` with the `banner` that leads back out, unless the deployment draws no panels at all; and the
 * right-hand column (`DESK_RIGHT`), the card and the camera controls beside it, as wide and tall as they are drawn
 * (`card`, `tools`), or until they are measured as tall as their room, down to 12 px above the operations panel at
 * its tallest or the tracker where it reaches under them.
 */
function hallPanels(w: number, h: number, banner: Size, tools?: Size, card?: Size): Box[] {
  const ui = uiScale(w, undefined, h)
  const L = w / ui
  const up = has('topbar') ? 0 : TOP_BAR
  const panels = deskPanels(w, h, false, config.ui === 'none' ? null : banner, HALL_GAP)
  if (has('topbar')) panels.push({ left: 0, right: w, top: 0, bottom: (64 + HALL_GAP) * ui })
  if (has('kpi') && L >= KPI_COLUMN_BELOW) panels.push({ left: 0, right: (31 + 3 * 212 + 2 * 10 + HALL_GAP) * ui, top: 0, bottom: (146 - up + HALL_GAP) * ui })
  if (has('tracker')) panels.push({ left: 0, right: (31 + Math.min(860, L - 62) + HALL_GAP) * ui, top: h - (26 + 121 + HALL_GAP) * ui, bottom: h })
  const top = DESK_RIGHT.top - up
  const under = Math.max(has('operations') ? (L < OPS_ON_TRACKER_BELOW ? 157 : 26) + deskSizes().ops + 12 : 0, has('tracker') && L < TRACKER_UNDER_BELOW ? 26 + 121 + 12 : 0, 16)
  const room = h / ui - under - top
  const column = (right: number, size: Size) => ({ left: w - (right + size.w + HALL_GAP) * ui, right: w - (right - HALL_GAP) * ui, top: (top - HALL_GAP) * ui, bottom: (top + size.h + HALL_GAP) * ui })
  if (has('detail')) panels.push(column(DESK_RIGHT.edge, card ?? { w: DESK_RIGHT.card, h: room }))
  if (has('controls')) panels.push(column(DESK_RIGHT.edge + (has('detail') ? DESK_RIGHT.card + DESK_RIGHT.gap : 0), tools ?? { w: touchScreen() ? 50 : 37, h: room }))
  return panels
}

/**
 * On a phone inside a hall, with the sheet as stepping in leaves it (collapsed): the `room` it keeps to, `HALL_GAP`
 * within the screen's edges, and the `panels` it keeps that clear of where it can: what stands at the top (the KPI
 * strip as measured, or the top bar: `phoneTopFoot`); the sheet's peek (`PHONE_PEEK`); the camera controls
 * (`phoneControls`); and the banner that leads back out (InsideBanner: 8 px in and 10 above the sheet, as wide and
 * tall as it is drawn, or until it is measured as wide as it may be, 72 px less than the screen, and 52 tall),
 * unless the deployment draws no panels at all.
 */
function phonePanels(w: number, h: number, banner?: Size): { room: Box; panels: Box[] } {
  const [g, far] = [HALL_GAP, 1e5]
  if (inSideSheet()) return sidePanels(w, h, banner)
  const panels: Box[] = [
    { left: -far, right: far, top: -far, bottom: Math.max(phoneTopFoot(), 0) + g },
    { left: -far, right: far, top: h - PHONE_PEEK - g, bottom: far },
  ]
  const controls = phoneControls(w, h, false, has, false)
  if (controls) panels.push({ left: controls.left - g, right: controls.right + g, top: controls.top - g, bottom: controls.bottom + g })
  if (config.ui !== 'none') {
    const b = banner ?? { w: w - 72, h: 52 }
    const foot = h - PHONE_PEEK - 10
    panels.push({ left: -far, right: 8 + b.w + g, top: foot - b.h - g, bottom: foot + g })
  }
  return { room: { left: g, right: w - g, top: g, bottom: h - g }, panels }
}

/**
 * As `phonePanels` beside a side sheet, open or collapsed (the room it takes open is kept for it): what stands at the
 * top; the sheet, `SIDE_SHEET.edge` px in from the right and `sideWidth` wide, from `sideTop` down; the camera controls
 * beside it (`phoneControls`); and the banner (InsideBanner: 8 px in and 8 up, as wide and tall as it is drawn, or until
 * it is measured as wide as it may be, to 8 px short of the camera controls' lane, and 52 tall).
 */
function sidePanels(w: number, h: number, banner?: Size): { room: Box; panels: Box[] } {
  const [g, far] = [HALL_GAP, 1e5]
  const sheet = w - SIDE_SHEET.edge - sideWidth(w)
  const panels: Box[] = [
    { left: -far, right: far, top: -far, bottom: Math.max(phoneTopFoot(), 0) + g },
    { left: sheet - g, right: far, top: sideTop() - g, bottom: far },
  ]
  // Where they stand beside the open sheet: collapsed they stand over it, and the view stays as framed.
  const controls = phoneControls(w, h, true, has, true)
  if (controls) panels.push({ left: controls.left - g, right: controls.right + g, top: controls.top - g, bottom: controls.bottom + g })
  if (config.ui !== 'none') {
    const b = banner ?? { w: w - sideWidth(w) - (SIDE_SHEET.edge + SIDE_SHEET.gap + sideStripRight() + 8), h: 52 }
    panels.push({ left: -far, right: 8 + b.w + g, top: h - 8 - b.h - g, bottom: far })
  }
  return { room: { left: g, right: w - g, top: g, bottom: h - g }, panels }
}

/** The px of a phone's screen the design's width (864 px of the 1440 layout) takes at least inside a hall, to stay readable. */
export const PHONE_HALL_LEAST = 130

/**
 * The least share of its design a phone shows a hall at (`PHONE_HALL_LEAST`), however short the room the panels
 * leave: the same size on screen on any phone.
 */
export const phoneHallFloor = (w: number, h: number) => Math.min(1, PHONE_HALL_LEAST / (864 * frameScale(w, h)))

type Pt = readonly [number, number]
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/** The convex hull of `points`, its corners in order. */
function hullOf(points: readonly Pt[]): Pt[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (sorted.length < 3) return sorted
  const half = (list: Pt[]) => {
    const out: Pt[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

/** Whether `v` lies inside the convex polygon `poly` (as `hullOf` gives it) by more than a sliver. */
function within(poly: readonly Pt[], v: Pt) {
  if (poly.length < 3) return false
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]]
    if (cross(a, b, v) <= 1e-6 * Math.hypot(b[0] - a[0], b[1] - a[1])) return false
  }
  return true
}

/**
 * The least move (across and down the screen, in px) that keeps every one of `shapes` (convex shapes on
 * screen, given by their corners) off every one of `panels` and within `room`, and meets every one of `limits`
 * ([a, b, c]: a·x + b·y ≤ c); null where none does. Shapes that do not fit in `room` one way are centred on it that
 * way. A shape lies over a panel for the moves inside one convex polygon (the panel less the shape, a Minkowski
 * difference), so the least move clear of them all is no move, the nearest point of one of those polygons' sides
 * or of a limit's line, or where two of them cross.
 */
export function clearMove(shapes: readonly (readonly Pt[])[], room: Box, panels: readonly Box[], limits: readonly (readonly [number, number, number])[]): Pt | null {
  const all = shapes.flat()
  const fit = (least: number, most: number): [number, number] => (least <= most ? [least, most] : [(least + most) / 2, (least + most) / 2])
  const [x0, x1] = fit(room.left - Math.min(...all.map((p) => p[0])), room.right - Math.max(...all.map((p) => p[0])))
  const [y0, y1] = fit(room.top - Math.min(...all.map((p) => p[1])), room.bottom - Math.max(...all.map((p) => p[1])))
  const lines = [...limits, [-1, 0, -x0], [1, 0, x1], [0, -1, -y0], [0, 1, y1]] as const
  // Only the polygons that reach into the room's moves can stand in the way.
  const blocks = shapes
    .flatMap((shape) =>
      panels.map((p) => hullOf(([[p.left, p.top], [p.right, p.top], [p.right, p.bottom], [p.left, p.bottom]] as const).flatMap(([px, py]) => shape.map(([sx, sy]): Pt => [px - sx, py - sy])))),
    )
    .filter((poly) => poly.some(([x]) => x > x0) && poly.some(([x]) => x < x1) && poly.some(([, y]) => y > y0) && poly.some(([, y]) => y < y1))
  const ok = (v: Pt) => lines.every(([a, b, c]) => a * v[0] + b * v[1] <= c + 1e-6) && !blocks.some((poly) => within(poly, v))
  // The sides as segments, the limits as lines through the room's moves.
  const span = 4 * (Math.abs(x0) + Math.abs(x1) + Math.abs(y0) + Math.abs(y1)) + 1e4
  const sides: [Pt, Pt][] = blocks.flatMap((poly) => poly.map((p, i): [Pt, Pt] => [p, poly[(i + 1) % poly.length]]))
  for (const [a, b, c] of lines) {
    const n = Math.hypot(a, b)
    const at: Pt = [(a * c) / (n * n), (b * c) / (n * n)]
    sides.push([
      [at[0] - (b / n) * span, at[1] + (a / n) * span],
      [at[0] + (b / n) * span, at[1] - (a / n) * span],
    ])
  }
  const found: Pt[] = [[0, 0]]
  for (const [a, b] of sides) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1)))
    found.push([a[0] + t * dx, a[1] + t * dy])
  }
  // Where two sides cross is on both, so it is a move only where both reach into the room's moves, and nearer than the
  // nearest move found so far only where both come nearer.
  const length = (v: Pt) => Math.hypot(v[0], v[1])
  const first = found.filter(ok).reduce((r, v) => Math.min(r, length(v)), Infinity)
  const reaches = ([a, b]: [Pt, Pt]) => Math.max(a[0], b[0]) >= x0 - 1e-3 && Math.min(a[0], b[0]) <= x1 + 1e-3 && Math.max(a[1], b[1]) >= y0 - 1e-3 && Math.min(a[1], b[1]) <= y1 + 1e-3
  const near = sides.filter((side, i) => length(found[i + 1]) <= first + 1e-9 && reaches(side))
  for (let i = 0; i < near.length; i++)
    for (let j = i + 1; j < near.length; j++) {
      const [a, b] = near[i]
      const [c, d] = near[j]
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])
      if (Math.abs(den) < 1e-12) continue
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den
      const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) found.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
    }
  return found.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).find(ok) ?? null
}

/**
 * A hall's bounds (`Hall.bounds`, in its own metres) as limits on a move of the view, in px across and down the screen
 * as `clearMove` takes them: a move takes the framed point, `mid` metres along the screen at the heading `az` with
 * `px` to the metre, the other way, and each row [a, b, c] (a * across + b * down <= c) keeps it within one edge of
 * the bounds, x0, x1, z0 and z1 in turn.
 */
export function boundsLimits(b: { x0: number; x1: number; z0: number; z1: number }, az: number, px: number, mid: { across: number; down: number }) {
  const [sin, cos, sinE] = [Math.sin(az), Math.cos(az), Math.sin(ELEVATION)]
  const at = onGround(mid.across, mid.down, az)
  const [x, z] = [at.x - INDOOR.x, at.z - INDOOR.z]
  const [ax, bx, az0, bz] = [cos, sin / sinE, -sin, cos / sinE]
  return [
    [ax, bx, (x - b.x0) * px],
    [-ax, -bx, (b.x1 - x) * px],
    [az0, bz, (z - b.z0) * px],
    [-az0, -bz, (b.z1 - z) * px],
  ] as const
}

/**
 * The view on stepping into a hall: its middle, 3 m towards the doors, at the heading the yard
 * opens at, as close as the 1440 x 900 design shows the whole floor. A smaller desktop window
 * shows it smaller, so that it takes the same share of the room beside the right-hand card as
 * there, rather than lying under the card. Where the floor, its walls or its racking would then lie
 * under a panel drawn over that room or within 8 px of it (`hallPanels`: the top bar, the KPI cards, the
 * tracker, the operations panel, the right-hand card and the camera controls (`card`, `tools`), and the
 * `banner` that leads back out, each as wide and tall as it is drawn; `BANNER_GUESS` wide until it is), the
 * view moves the least that clears them, no further than the room or where the hall already reached, and
 * keeps what it frames within the hall's bounds (`Hall.bounds`), as the view inside is
 * held; it shows the hall smaller where no move does. A phone shows the design within the screen's edges and
 * clear of its panels (`phonePanels`) by the same least move, and where none does, as large as one does, though
 * no smaller than its floor (`phoneHallFloor`); where none does even there, at the floor with the least of the hall
 * under the panels.
 */
export function hallFrame(hall: Hall, { banner, tools, card }: { banner?: Size; tools?: Size; card?: Size } = {}) {
  const design = Math.min((1440 * 0.6) / hall.width, (900 * 0.74) / hall.depth)
  const centre = { x: INDOOR.x, z: INDOOR.z + 3, az: HOME_AZIMUTH }
  const w = window.innerWidth
  const h = window.innerHeight
  const phone = inPhoneLayout()
  const fs = frameScale(w, h)
  const az = centre.az
  const [sin, cos, sinE, cosE] = [Math.sin(az), Math.cos(az), Math.sin(ELEVATION), Math.cos(ELEVATION)]
  const onPhone = phone ? phonePanels(w, h, banner) : null
  const panels = onPhone ? onPhone.panels : hallPanels(w, h, banner ?? { w: BANNER_GUESS, h: deskSizes().banner }, tools, card)
  const shapes = hall.shapes.map((corners) => corners.map(([x, z, y]) => [INDOOR.x + x, INDOOR.z + z, y]))
  const set = alongScreen([[centre.x, centre.z, 0]], az)
  const home = { across: set.across[0], down: set.down[0] }
  // Where the framed point stands on screen: left of the card where one is drawn, by the hold the rig adds to it;
  // on a phone, whose collapsed sheet holds none, in the middle; beside a side sheet, in the middle of the room left
  // of it, `lift` px above the screen's middle (below it where negative).
  const beside = phone && inSideSheet()
  const side = beside ? (w - sideRoomRight(w)) / 2 : phone ? 0 : deskHold(w, h).side * fs
  const lift = beside ? sideLift(h) : 0
  // The shapes' corners on screen through the rig's lens, at a zoom and with the framed point at `mid`: the lens looks
  // at the point the hold puts in the middle of the screen.
  const place = (px: number, mid: { across: number; down: number }) => {
    const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
    const middle = ((mid.down + lift / px) / sinE) * cosE
    return shapes.map((corners) => {
      const { across, down } = alongScreen(corners, az)
      return corners.map(([x, z, y], i): Pt => {
        const near = (x * sin + z * cos) * cosE + y * sinE
        const k = cam.perspective ? distance / (distance - (near - middle)) : 1
        return [w / 2 + ((across[i] - mid.across) * px - side) * k, h / 2 + ((down[i] - mid.down) * px - lift) * k]
      })
    })
  }
  const b = hall.bounds
  const limits = (px: number, mid: { across: number; down: number }) => boundsLimits(b, az, px, mid)
  // On a phone the design, within the screen's edges (`phonePanels`); on a desktop its share of the room beside the
  // card, in that room or where the hall already reached.
  let share = 1
  let room: Box = onPhone?.room ?? { left: -1e4, right: w + 1e4, top: -1e4, bottom: h + 1e4 }
  if (!onPhone) {
    const [left, right] = roomBeside(w, h)
    const [l0, r0] = roomBeside(1440, 900)
    share = Math.max(0.2, Math.min(1, left / l0, right / r0))
    const first = extent(place(design * share * fs, home).flatMap((s) => s.map(([x, y]) => ({ left: x, right: x, top: y, bottom: y }))))
    const box = deskBox(w, h)
    room = { left: Math.min(box.left, first.left), right: Math.max(box.right, first.right), top: Math.min(box.top, first.top), bottom: Math.max(box.bottom, first.bottom) }
  }
  // Whether the shapes on screen lie within a box (to a fiftieth of a px).
  const inside = (on: readonly (readonly Pt[])[], box: Box) => on.every((s) => s.every(([x, y]) => x >= box.left - 0.02 && x <= box.right + 0.02 && y >= box.top - 0.02 && y <= box.bottom + 0.02))
  // At a share, the view moved the least from the design's own middle (or `from`) that keeps clear of `avoid`, and
  // whether one does: moving changes what the lens enlarges, so a few tries, each the least further move from there.
  const settleAt = (at: number, avoid = panels, from = home) => {
    const px = design * at * fs
    const mid = { ...from }
    for (let i = 0; i < 12; i++) {
      const move = clearMove(place(px, mid), room, avoid, limits(px, mid))
      if (!move) break
      // A phone's hall is clear only within the screen's edges (its room), which a larger one cannot be.
      if (Math.hypot(move[0], move[1]) < 0.01) return { mid, clear: !onPhone || inside(place(px, mid), room) }
      mid.across -= move[0] / px
      mid.down -= move[1] / px
    }
    return { mid, clear: false }
  }
  // On a phone, at a share, the view moved the least that leaves the least of the hall under a panel: clear of the
  // screen's edges and of each panel drawn over it made smaller by as little as clears them, by halves; each from
  // the last view that cleared, so that what the lens enlarges changes little on the way (where panels leave the
  // hall a narrow way between them, as beside a side sheet on a short screen, a move from far off misses it).
  const leastUnder = (at: number) => {
    const inset = (d: number) => panels.map((p) => ({ left: p.left + d, right: p.right - d, top: p.top + d, bottom: p.bottom - d })).filter((p) => p.left < p.right && p.top < p.bottom)
    let [clear, under] = [0, h / 2]
    let got = settleAt(at, inset(under))
    // Wider than the screen even so: in the hall at least.
    if (!got.clear) return settleAt(at, [])
    for (let i = 0; i < 11; i++) {
      const d = (clear + under) / 2
      const next = settleAt(at, inset(d), got.mid)
      if (next.clear) [under, got] = [d, next]
      else clear = d
    }
    return got
  }
  let got = settleAt(share)
  if (!got.clear && onPhone) {
    // On a phone, the largest share from its floor up that clears the panels, by halves; at the floor, where none
    // does, with the least of it under them.
    let [low, high] = [phoneHallFloor(w, h), share]
    got = settleAt(low)
    if (got.clear)
      for (let i = 0; i < 10; i++) {
        const between = (low + high) / 2
        const next = settleAt(between)
        if (next.clear) [low, got] = [between, next]
        else high = between
      }
    else got = leastUnder(low)
    share = low
  } else if (!got.clear) {
    // As large as clears the panels: a step smaller at a time, then the largest between the last two steps.
    let over = share
    while (!got.clear && share > 0.2) {
      over = share
      share = Math.max(0.2, share * 0.96)
      got = settleAt(share)
    }
    if (got.clear)
      for (let i = 0; i < 6; i++) {
        const between = (share + over) / 2
        const next = settleAt(between)
        if (next.clear) [share, got] = [between, next]
        else over = between
      }
    // As small as the view goes and still under a panel: in the room and the hall at least.
    else got = settleAt(share, [])
  }
  const move = onGround(got.mid.across - home.across, got.mid.down - home.down, az)
  const [x, z] = [centre.x + move.x - INDOOR.x, centre.z + move.z - INDOOR.z]
  return { x: INDOOR.x + Math.max(b.x0, Math.min(b.x1, x)), z: INDOOR.z + Math.max(b.z0, Math.min(b.z1, z)), zoom: design * share, az }
}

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
  /** How high the ground is that the view stands over: the level its points on the plan are told on. */
  y: 0,
  /** The ground point a zoom keeps where it is on screen, while it glides there (`zoomAt`). */
  pivot: null as { x: number; z: number } | null,
  follow: null as Ref | null,
  /** Viewport width / 1440, so framing is identical on any screen. */
  scale: 1,
  dragging: false,
  /** Something in the scene is being moved by the pointer, which then does not move the view. */
  held: false,
  /** performance.now() of the last pan/rotate release, to tell drags from clicks. */
  dragEndedAt: 0,
  /** Which lens is live, and where the four screen corners meet the ground (x,z pairs). */
  perspective: true,
  corners: new Float32Array(8),
  /** While indoors: the rectangle the view may pan within, and the furthest it may zoom out. */
  bounds: null as { x0: number; x1: number; z0: number; z1: number; zoomMin: number } | null,
}

/** The last goal the rig took that was all numbers. */
const taken = { gx: cam.gx, gz: cam.gz, gzoom: cam.gzoom, gaz: cam.gaz, hold: cam.hold }

/**
 * Run by the rig each frame before it eases: a goal that is not a number (one worked out for a window
 * with no size) is not taken, and the last one that was stays; a camera gone astray starts again from it.
 */
export function keepFinite() {
  if ([cam.gx, cam.gz, cam.gzoom, cam.gaz, cam.hold.side, cam.hold.up].every(Number.isFinite)) Object.assign(taken, { gx: cam.gx, gz: cam.gz, gzoom: cam.gzoom, gaz: cam.gaz, hold: cam.hold })
  else Object.assign(cam, taken)
  if (![cam.x, cam.z, cam.zoom, cam.az].every(Number.isFinite)) Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz })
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
export function siteInView(hold = cam.hold): string | null {
  // As the camera stands now, mid-turn included.
  const [lx, lz] = holdAt(hold, cam.zoom, cam.az)
  const x = cam.x - lx
  const z = cam.z - lz
  let best: string | null = null
  let bestD = 58 / networkScale()
  for (const id of domain().places) {
    const s = domain().place(id)
    const d = Math.hypot(s.origin[0] - x, (s.origin[1] - z) * 1.1)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

export function flyTo(x: number, z: number, zoom?: number, az?: number) {
  cam.pivot = null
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

/** A zoom the view may have: no further out than all of it takes, or than a hall lets it be. */
const zoomTo = (zoom: number) => Math.max(zoomMin(), cam.bounds?.zoomMin ?? 0, Math.min(ZOOM_MAX, zoom))

/**
 * Zooms the view about the middle of the room the panels leave, where a pick is framed, as `rotateBy` turns it: the +/-
 * keys and buttons leave that point where it is.
 */
export const zoomBy = (factor: number) => {
  cam.pivot = null
  const [ax, az] = holdAt(cam.hold)
  cam.gzoom = zoomTo(cam.gzoom * factor)
  const [bx, bz] = holdAt(cam.hold)
  cam.gx += bx - ax
  cam.gz += bz - az
}

/** How high the ground is at a point of the plan; a hall's floor is level. */
export const landAt = (x: number, z: number) => (cam.bounds ? 0 : (domain().land?.()?.at(x, z) ?? 0))

/** The ground point the lens draws at a point of the window, as the view stands now. */
export function groundAt(sx: number, sy: number) {
  let at = levelAt(sx, sy)
  if (cam.bounds || !domain().land?.()) return at
  // Where the ground is higher or lower than the level looked at, the line of sight meets it sooner or later: nearer each time.
  for (let i = 0, high = 0; i < 12; i++) {
    const next = high + (landAt(at.x, at.z) - cam.y - high) * 0.7
    if (Math.abs(next - high) < 0.05) break
    at = levelAt(sx, sy, (high = next))
  }
  return at
}

/** The same on level ground, `high` metres over that the view stands on. */
function levelAt(sx: number, sy: number, high = 0) {
  const w = window.innerWidth
  const h = window.innerHeight
  const px = cam.zoom * frameScale(w, h)
  const [a, b] = [(sx - w / 2) / px, (sy - h / 2) / px]
  const [sinE, cosE] = [Math.sin(ELEVATION), Math.cos(ELEVATION)]
  if (!cam.perspective) {
    const { x, z } = onGround(a, b, cam.az)
    const nearer = (high * cosE) / sinE
    return { x: cam.x + x + nearer * Math.sin(cam.az), z: cam.z + z + nearer * Math.cos(cam.az) }
  }
  // From the lens through that point, `distance` before the middle, down to the ground.
  const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
  const t = (distance * sinE - high) / (distance * sinE + b * cosE)
  const toward = distance * cosE + t * (b * sinE - distance * cosE)
  return { x: cam.x + a * t * Math.cos(cam.az) + toward * Math.sin(cam.az), z: cam.z - a * t * Math.sin(cam.az) + toward * Math.cos(cam.az) }
}

/**
 * Zooms the view to or from a point of the window, as a wheel does: what is under the pointer stays there. While a thing
 * is followed, that stays in the middle instead.
 */
export function zoomAt(factor: number, sx: number, sy: number) {
  if (cam.follow) return zoomBy(factor)
  const at = groundAt(sx, sy)
  const gzoom = zoomTo(cam.gzoom * factor)
  // The view seen from further off, or closer to, is the same picture about any point of the ground.
  const by = cam.zoom / gzoom
  cam.gx = at.x + (cam.x - at.x) * by
  cam.gz = at.z + (cam.z - at.z) * by
  cam.gzoom = gzoom
  cam.pivot = at
}

/** Two fingers on the glass, their middle gone `from` one point `to` another: the ground under them goes with them, larger by `factor` and turned. */
export function gripBy(from: { x: number; y: number }, to: { x: number; y: number }, factor: number, turn: number) {
  const held = groundAt(from.x, from.y)
  cam.pivot = null
  cam.zoom = cam.gzoom = zoomTo(cam.zoom * factor)
  cam.az = cam.gaz = cam.az + turn
  const now = groundAt(to.x, to.y)
  cam.gx = cam.x += held.x - now.x
  cam.gz = cam.z += held.z - now.z
}

/** Turns the view about the middle of the room the panels leave, where a pick is framed, not about the screen's. */
export const rotateBy = (angle: number) => {
  cam.pivot = null
  const [ax, az] = holdAt(cam.hold)
  cam.gaz += angle
  const [bx, bz] = holdAt(cam.hold)
  cam.gx += bx - ax
  cam.gz += bz - az
}

/**
 * Turns the view at once, as a drag or a twist does, by `angle` from the heading it shows: the live view and
 * the goal both, about the middle of the room the panels leave, as `rotateBy` turns the goal (the rig eases
 * that point, so it stays where it is).
 */
export function turnBy(angle: number) {
  cam.pivot = null
  const to = cam.az + angle
  const [lx, lz] = holdAt(cam.hold, cam.gzoom, cam.az)
  const [gx, gz] = holdAt(cam.hold, cam.gzoom, cam.gaz)
  const [nx, nz] = holdAt(cam.hold, cam.gzoom, to)
  cam.x += nx - lx
  cam.z += nz - lz
  cam.gx += nx - gx
  cam.gz += nz - gz
  cam.az = cam.gaz = to
}

/** Drag-pan by a screen-space delta in CSS pixels. */
export function panBy(dx: number, dy: number) {
  cam.pivot = null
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
