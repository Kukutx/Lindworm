import { isPhoneWidth, phoneLift, uiScale } from '../app/layout'
import type { EntityRef } from '../types'

/** Isometric rig constants. Elevation is fixed so the scene can never flip. */
export const ELEVATION = (33 * Math.PI) / 180
export const HOME_AZIMUTH = (52 * Math.PI) / 180
/** Field of view of the perspective lens: narrow, so depth is felt without distorting the yard. */
export const FOV = 15
export const ZOOM_MIN = 1.5
export const ZOOM_MAX = 70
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
  if (isPhoneWidth(window.innerWidth)) {
    if (!selected) return [0, 0]
    // Towards the viewer on the ground moves the point up the screen. The scale
    // comes from the window: a link's selection lands before the first frame sets `cam.scale`.
    const d = phoneLift(window.innerHeight) / (zoom * frameScale(window.innerWidth, window.innerHeight) * Math.sin(ELEVATION))
    return [Math.sin(cam.gaz) * d, Math.cos(cam.gaz) * d]
  }
  const d = (170 * uiScale(window.innerWidth)) / (zoom * cam.scale)
  return [Math.cos(cam.gaz) * d, -Math.sin(cam.gaz) * d]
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
