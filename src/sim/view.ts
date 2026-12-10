import { CARRIERS, PRODUCTS } from '../data/catalog'
import { SITES, groundY } from '../data/sites'
import { formatNumber, formatPercent, formatTime } from '../i18n'
import type { Dock, EntityRef, SiteId, Truck } from '../types'
import { PALLET_SIZE } from '../scene/models'
import { MINUTES_PER_PALLET } from './history'
import { SECONDS_PER_SIM_MINUTE, findCharger, findContainer, findDock, findForklift, findPallet, findTruck, world } from './world'

// What the interface *says* lives in ./wording; this file is the numbers and positions.
export * from './wording'

/**
 * "HH:MM" on the 24-hour clock, the same in every language: for what other programs read (the host API's
 * clock and alert times). What the interface shows is `fmtTime`.
 */
export const fmtClock = (minutes: number) => {
  const m = Math.floor(minutes)
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// Every figure the interface prints is written in the reader's language: "7,200 kg" in English is "7.200 kg"
// in German, where "7,200" would read as seven point two.
/** A time of day for the interface, from clock minutes: "09:05", in the reader's language. */
export const fmtTime = (minutes: number) => formatTime(minutes)
/** A whole number for the interface, grouped as the reader's language groups it: "7,200", "7.200". */
export const fmtInt = (n: number) => formatNumber(Math.round(n))
/** A number with a fixed count of decimals for the interface: "32.7", "32,7". */
export const fmtNum = (n: number, digits: number) => formatNumber(n, digits)
/** A percentage, out of 100, for the interface: "78%", "78 %" in German. */
export const fmtPct = (n: number, digits = 0) => formatPercent(n, digits)
/** "+12", "−3", "+0.4%": the sign always shown, with a true minus sign; a `percent` change as a percentage. */
export const fmtChange = (n: number, digits = 0, percent = false) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${percent ? formatPercent(Math.abs(n), digits) : formatNumber(Math.abs(n), digits)}`

/* ---------------------------------------------------------------- */
/*  Trucks                                                            */
/* ---------------------------------------------------------------- */

/** Metres still to drive before the truck is parked on its bay (or off the map). */
export function truckDistanceLeft(t: Truck) {
  let d = 0
  for (let i = t.leg; i < t.legs.length; i++) d += t.legs[i].length - (i === t.leg ? t.s : 0)
  return d
}

/** Total length of the truck's current route, for progress bars. */
export const truckRouteLength = (t: Truck) => t.legs.reduce((a, l) => a + l.length, 0)

/** Simulated minutes until arrival (moving) or until the bay work is done. */
export function truckMinutesLeft(t: Truck) {
  if (t.phase === 'working') return Math.max(1, Math.ceil((t.total - t.done) * MINUTES_PER_PALLET))
  let seconds = t.phase === 'gate' ? t.timer : 0
  for (let i = t.leg; i < t.legs.length; i++) seconds += (t.legs[i].length - (i === t.leg ? t.s : 0)) / t.legs[i].speed
  return Math.max(1, Math.ceil(seconds / SECONDS_PER_SIM_MINUTE))
}

export const truckSpeedKmh = (t: Truck) => Math.round(t.speed * 3.5)
export const carrierOf = (t: Truck) => CARRIERS[t.carrier]
export const dockLabel = (t: Truck) => findDock(t.dockId)?.label ?? '—'

/* ---------------------------------------------------------------- */
/*  Docks and forklifts                                               */
/* ---------------------------------------------------------------- */
export const dockTruck = (d: Dock) => (d.truckId ? findTruck(d.truckId) : undefined)

/* ---------------------------------------------------------------- */
/*  Site roll-ups                                                     */
/* ---------------------------------------------------------------- */
export function siteStats(id: SiteId) {
  const site = world.sites[id]
  const docks = world.docks.filter((d) => d.siteId === id)
  const trucks = world.trucks.filter((t) => t.siteId === id && t.phase !== 'scheduled')
  const forklifts = world.forklifts.filter((f) => f.siteId === id)
  // At a bay or reversing into one: on site, as the KPI and programs count it. With `onTheWay`, every truck but those
  // driving away.
  const docked = trucks.filter((t) => t.phase === 'working' || t.phase === 'docking').length
  // Not on site yet: on the road or at the gate. A truck reversing into its bay is on site.
  const onTheWay = trucks.filter((t) => t.phase === 'enroute' || t.phase === 'gate').length
  const busy = docks.filter((d) => d.truckId).length
  // Charging, or on the way back to charge ("Returning"), is not working.
  const working = forklifts.filter((f) => f.state !== 'charging' && f.state !== 'toCharger').length
  const lead = forklifts.find((f) => f.state !== 'charging' && f.truckId) ?? forklifts[0]
  return {
    site,
    docks,
    trucks,
    forklifts,
    docked,
    onTheWay,
    busy,
    working,
    lead,
    staged: world.pallets.filter((p) => p.siteId === id && p.pin).length,
    pct: Math.round((site.stock / site.capacity) * 100),
  }
}

/** The truck whose shipment the tracker shows when nothing is selected, among these sites' trucks. */
export function primaryTruck(ids: readonly SiteId[]) {
  const trucks = world.trucks.filter((t) => ids.includes(t.siteId) && t.phase !== 'scheduled')
  return (
    trucks.find((t) => t.phase === 'working' && t.done < t.total) ??
    trucks.find((t) => t.phase === 'working') ??
    trucks.find((t) => t.phase !== 'departing') ??
    trucks[0]
  )
}

/* ---------------------------------------------------------------- */
/*  Entities in world space                                           */
/* ---------------------------------------------------------------- */
export interface Pose {
  x: number
  y: number
  z: number
  heading: number
  /** Bounding box: width (x), height (y), depth (z) before heading is applied. */
  w: number
  h: number
  d: number
}

/** Fills `out` with where an entity is right now. Returns false if it is gone. */
export function poseOf(ref: EntityRef, out: Pose): boolean {
  out.heading = 0
  out.y = 0
  switch (ref.kind) {
    case 'truck': {
      const t = findTruck(ref.id)
      if (!t) return false
      out.x = t.x
      out.z = t.z
      out.heading = t.heading
      out.w = 3.0
      out.h = 4.0
      out.d = 9.3
      return true
    }
    case 'forklift': {
      const f = findForklift(ref.id)
      if (!f) return false
      out.x = f.x + Math.sin(f.heading) * 0.45
      out.z = f.z + Math.cos(f.heading) * 0.45
      out.y = groundY(f.siteId, f.x, f.z)
      out.heading = f.heading
      out.w = 1.6
      out.h = 2.6
      out.d = 3.4
      return true
    }
    case 'pallet': {
      const p = findPallet(ref.id)
      if (!p) return false
      const s = PALLET_SIZE[PRODUCTS[p.product].look]
      out.x = p.x
      out.z = p.z
      out.heading = p.rot
      out.w = s[0] + 0.25
      out.h = s[1] + 0.2
      out.d = s[2] + 0.3
      return true
    }
    case 'dock': {
      const d = findDock(ref.id)
      if (!d) return false
      out.x = d.x + Math.sin(d.heading) * 0.2
      out.z = d.z + Math.cos(d.heading) * 0.2
      out.heading = d.heading
      out.w = 3.9
      out.h = 1.5
      out.d = 10.6
      return true
    }
    case 'charger': {
      const c = findCharger(ref.id)
      if (!c) return false
      out.x = c.x
      out.z = c.z
      out.y = groundY(c.siteId, c.x, c.z)
      out.w = 1.15
      out.h = 1.75
      out.d = 0.95
      return true
    }
    case 'container': {
      const c = findContainer(ref.id)
      if (!c) return false
      out.x = c.x
      out.y = c.y
      out.z = c.z
      out.heading = c.rot
      out.w = 6.4
      out.h = 2.8
      out.d = 2.8
      return true
    }
    case 'site': {
      const s = SITES[ref.id as SiteId]
      if (!s) return false
      out.x = s.origin[0] + s.bounds.c[0]
      out.z = s.origin[1] + s.bounds.c[2]
      out.w = s.bounds.s[0]
      out.h = s.bounds.s[1]
      out.d = s.bounds.s[2]
      return true
    }
  }
}

export function siteOf(ref: EntityRef): SiteId | undefined {
  switch (ref.kind) {
    case 'truck':
      return findTruck(ref.id)?.siteId
    case 'forklift':
      return findForklift(ref.id)?.siteId
    case 'pallet':
      return findPallet(ref.id)?.siteId
    case 'dock':
      return findDock(ref.id)?.siteId
    case 'charger':
      return findCharger(ref.id)?.siteId
    case 'container':
      return findContainer(ref.id)?.siteId
    case 'site':
      return ref.id as SiteId
  }
}

export const isMoving = (ref: EntityRef) => {
  if (ref.kind === 'forklift') return true
  if (ref.kind !== 'truck') return false
  const t = findTruck(ref.id)
  return !!t && t.phase !== 'working'
}
