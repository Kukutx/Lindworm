import { CARRIERS, PRODUCTS, isCarrier, isProduct } from '../data/catalog'
import { SITES } from '../data/sites'
import { t } from '../../../i18n'
import type { Status, Tone } from '../../../domain'
import type { DelayReason } from '../protocol/contract'
import type { Alert } from './alerts'
import type { Visit } from './history'
import type { Charger, Dock, EntityRef, Forklift, OpsEvent, ProductKey, SiteId, Truck } from '../types'
import { dockTruck, fmtInt, fmtNum, fmtTime, truckMinutesLeft, truckMinutesToBay } from './view'
import { findCharger, findContainer, findDock, findForklift, findPallet, findTruck, isCharged, truckLateness, world } from './world'

/**
 * Everything the interface says about the live world, in the current
 * language. Kept apart from the numbers in `view.ts` so that all wording — and
 * so all translation — lives in one place.
 */

export type { Status, Tone }

export const productName = (key: ProductKey) => t(PRODUCTS[key].name)
export const productCategory = (key: ProductKey) => t(PRODUCTS[key].category)

/* ---------------------------------------------------------------- */
/*  Counts and units                                                  */
/* ---------------------------------------------------------------- */
// Every count names what it counts, in the same words everywhere: trucks are "docked" (at a bay or reversing
// into one) or "inbound" (on the road or at the gate), bays are "in use" while a truck is docked at them, and a
// fraction is always followed by what it is a fraction of.

/** A site's trucks, as every short line gives them. */
export const trucksLine = (docked: number, inbound: number) => t('{a} docked · {b} inbound', { a: docked, b: inbound })
/** The site switcher's second line: how full the site is and how many trucks are docked. */
export const siteLine = (pct: number, docked: number) => t('{pct}% full · {n} docked', { pct, n: docked })
/** Trucks docked at a site, alone: the site's card in the scene. */
export const dockedCount = (n: number) => t('{n} docked', { n })
/** How far a truck's work on its bay has got: loaded onto an outbound truck, unloaded from an inbound one. */
export const palletsMoved = (flow: Truck['flow'], done: number, total: number) =>
  t(flow === 'outbound' ? '{a}/{b} pallets loaded' : '{a}/{b} pallets unloaded', { a: done, b: total }, total)
/** Pallets moved of a truck's load, short, where the state beside it says which way: a list's progress. */
export const palletCount = (done: number, total: number) => t('{a}/{b} pallets', { a: done, b: total }, total)
/** The same count without its unit, for a cell too narrow for the word (a phone's list row). */
export const palletFraction = (done: number, total: number) => `${fmtInt(done)}/${fmtInt(total)}`
/** Speeds in whole km/h, a vehicle that stands still as "0 km/h". */
export const speedText = (kmh: number) => t('{n} km/h', { n: Math.round(kmh) })
/** Weights in kilograms, grouped ("7,200 kg"), whatever their size, so two weights compare at a glance. */
export const weightText = (kg: number) => t('{n} kg', { n: fmtInt(kg) })
/** Energy in kilowatt-hours, to a tenth ("32.7 kWh"). */
export const energyText = (kwh: number) => t('{n} kWh', { n: fmtNum(kwh, 1) })
/** A truck's visit to a bay that is over: when, and how far its work got. */
export const visitText = (v: Visit) => `${fmtTime(v.start)}–${fmtTime(v.end ?? world.clock)} · ${palletsMoved(v.flow, v.pallets, v.total)}`
/** Distance a vehicle still has to drive, spelled out so that it does not read as minutes beside a time. */
export const distanceText = (metres: number) => {
  const n = Math.max(0, Math.round(metres))
  return t('{n} metres to go', { n }, n)
}

/* ---------------------------------------------------------------- */
/*  Trucks                                                            */
/* ---------------------------------------------------------------- */
/**
 * A bay's name in the reader's language, where it is one of those bays have unless somebody names them: "Bay 2", "In 1", "Out 1". A
 * name of its own stays as it was given, and so do the ids and the plates over the doors.
 */
export function bayName(label: string) {
  const [, word, n] = /^(Bay|In|Out) (\d+)$/.exec(label) ?? []
  return word === 'Bay' ? t('Bay {n}', { n }) : word === 'In' ? t('In {n}', { n }) : word === 'Out' ? t('Out {n}', { n }) : label
}
export function dockLabel({ dockId }: Truck) {
  const dock = findDock(dockId)
  return dock ? bayName(dock.label) : '—'
}

export function truckStatus(tr: Truck): Status {
  switch (tr.phase) {
    case 'working':
      if (tr.done >= tr.total) return { label: tr.flow === 'outbound' ? t('Loaded') : t('Unloaded'), tone: 'green' }
      return { label: tr.flow === 'outbound' ? t('Loading') : t('Unloading'), tone: 'green' }
    case 'gate':
      return tr.held ? { label: t('Held at gate'), tone: 'amber' } : { label: t('At gate'), tone: 'blue' }
    case 'docking':
      return { label: t('Docking'), tone: 'blue' }
    case 'departing':
      return { label: t('Departing'), tone: 'blue' }
    default:
      return { label: t('En route'), tone: 'blue' }
  }
}

export function truckSummary(tr: Truck) {
  const bay = dockLabel(tr)
  const site = tr.siteId
  switch (tr.phase) {
    case 'working':
      // Where it is; how far its work has got is the meter under this line.
      return `${site} · ${bay}`
    case 'gate':
      return tr.held ? t('Waiting for release · {bay}', { bay }) : t('Checking in for {bay} · {site}', { bay, site })
    case 'docking':
      return tr.leg === 2 ? t('Reversing into {bay} · {site}', { bay, site }) : t('Pulling up to {bay} · {site}', { bay, site })
    case 'departing':
      return t('Leaving {site} · {dest}', { site, dest: world.shipments[tr.shipmentId]?.destination ?? '' })
    default:
      return t('To {site} · ETA {n} min', { site, n: truckMinutesLeft(tr) })
  }
}

export function truckEta(tr: Truck) {
  const n = truckMinutesLeft(tr)
  if (tr.phase === 'working') return tr.done >= tr.total ? t('Ready to leave') : t('Done in {n} min', { n })
  if (tr.phase === 'departing') return t('On its way')
  return `${fmtTime(world.clock + n)} (${t('{n} min', { n })})`
}

const REASONS: Record<DelayReason, () => string> = {
  traffic: () => t('Traffic'),
  weather: () => t('Weather'),
  breakdown: () => t('Breakdown'),
  customs: () => t('Customs'),
  loading: () => t('Loading took longer'),
  earlier_stop: () => t('Held up at an earlier stop'),
}
/** Why a truck is late, in the reader's language where it is one of the reasons known here, else as it was reported. */
export const reasonText = (reason: string) => (Object.hasOwn(REASONS, reason) ? REASONS[reason as DelayReason]() : t(reason))

/** How a truck keeps to its plan; null where that is not known. */
export function latenessText(tr: Truck): string | null {
  const late = truckLateness(tr)
  if (late === null) return null
  return late === 0 ? t('on time') : late > 0 ? t('{n} min late', { n: late }) : t('{n} min early', { n: -late })
}

/** What is on board, against the pallet spaces the truck has, and its weight. */
export const truckCargo = (tr: Truck) => {
  const onBoard = tr.flow === 'outbound' ? tr.done : tr.total - tr.done
  return `${t('{a}/{b} pallet spaces', { a: onBoard, b: tr.capacity }, tr.capacity)} · ${weightText(onBoard * 400)}`
}

/** The shipment card's figures: how long the truck has to go (beside its state) and where it is. */
export function truckProgress(tr: Truck): { when: string; where: string } {
  const n = truckMinutesLeft(tr)
  if (tr.phase === 'working') return { when: tr.done >= tr.total ? t('ready') : t('{n} min left', { n }), where: `${tr.siteId} · ${dockLabel(tr)}` }
  if (tr.phase === 'departing') return { when: '', where: t('Left {site} · {time}', { site: tr.siteId, time: fmtTime(world.clock) }) }
  return { when: t('{n} min', { n }), where: t('Arriving {time}', { time: fmtTime(world.clock + n) }) }
}

/* ---------------------------------------------------------------- */
/*  Docks, chargers, forklifts                                        */
/* ---------------------------------------------------------------- */
/**
 * A bay's state. A closed bay says so even while a truck booked before it
 * closed is still on its way or at work; the line beside it names that truck.
 * Booked and arriving are the plan going ahead, so they are blue, not the
 * amber of something to act on.
 */
export function dockStatus(d: Dock): Status {
  if (d.closed) return { label: t('Closed'), tone: 'red' }
  const tr = dockTruck(d)
  if (!tr) return { label: t('Available'), tone: 'grey' }
  if (tr.phase === 'working') return truckStatus(tr)
  // The truck's own word for this phase, so the bay and the truck say the same.
  if (tr.phase === 'docking') return { label: t('Docking'), tone: 'blue' }
  return { label: t('Booked'), tone: 'blue' }
}

export function dockSummary(d: Dock) {
  const tr = dockTruck(d)
  if (!tr) return d.closed ? t('Closed to new trucks') : t('No truck assigned')
  if (tr.phase === 'working') return `${tr.id} · ${palletsMoved(tr.flow, tr.done, tr.total)}`
  if (tr.phase === 'docking') return t('{truck} is reversing in', { truck: tr.id })
  return t('{truck} due in {n} min', { truck: tr.id, n: truckMinutesToBay(tr) })
}

/** `long` gives the fuller wording used on the forklift's own card and label. */
export function forkliftStatus(f: Forklift, long = false): Status {
  if (f.state === 'charging') return isCharged(f) ? { label: t('Idle'), tone: 'grey' } : { label: t('Charging'), tone: 'blue' }
  if (f.state === 'toCharger') return { label: t('Returning'), tone: 'blue' }
  const tr = f.truckId ? findTruck(f.truckId) : undefined
  const unloading = tr?.flow === 'inbound'
  return { label: long ? (unloading ? t('Unloading truck') : t('Loading truck')) : unloading ? t('Unloading') : t('Loading'), tone: 'green' }
}

export function forkliftActivity(f: Forklift) {
  if (f.state === 'charging') {
    const charger = findCharger(f.chargerId)?.label ?? '—'
    // Sent to charge by an operator: it takes no work until full, then goes back on call by itself.
    if (f.resting) return t('Charging at {charger} · no jobs until full', { charger })
    return t(isCharged(f) ? 'Idle at {charger}' : 'Charging at {charger}', { charger })
  }
  if (f.state === 'toCharger') return t('Returning to {charger}', { charger: findCharger(f.chargerId)?.label ?? '' })
  const tr = f.truckId ? findTruck(f.truckId) : undefined
  if (!tr) return t('Awaiting task')
  return t(tr.flow === 'inbound' ? 'Unloading {truck} at {bay}' : 'Loading {truck} at {bay}', { truck: tr.id, bay: dockLabel(tr) })
}

/** A charger's state: charging its forklift, done with it (the forklift on it is full), or free for one. */
export function chargerStatus(c: Charger): Status {
  const f = findForklift(c.forkliftId)
  if (!f || f.state !== 'charging') return { label: t('Free'), tone: 'grey' }
  return isCharged(f) ? { label: t('Charged'), tone: 'green' } : { label: t('Charging'), tone: 'blue' }
}

/**
 * How a site's operations are doing, from its own alerts (warnings and worse;
 * a closed bay is a notice, not a problem). Low stock is a reorder task: it
 * shows on the inventory row and in the bell, and does not turn the site
 * amber. Without a site, the whole network. While the link to the backend is
 * down or not yet up, nobody can say.
 */
export function siteStatus(alerts: readonly Alert[], siteId?: SiteId): Status {
  if (world.link === 'offline' || world.link === 'connecting') return { label: t('Status unknown'), tone: 'grey' }
  const own = alerts.filter((a) => a.code !== 'stock.low' && (!siteId || a.siteId === siteId))
  if (own.some((a) => a.severity === 'critical')) return { label: t('Action needed'), tone: 'red' }
  if (own.some((a) => a.severity === 'warning')) return { label: t('Needs attention'), tone: 'amber' }
  return { label: t('Operational'), tone: 'green' }
}

/* ---------------------------------------------------------------- */
/*  Labels and the activity feed                                      */
/* ---------------------------------------------------------------- */
/** [code, caption] for the floating world-space pill. */
export function labelOf(ref: EntityRef): [string, string] | null {
  switch (ref.kind) {
    case 'truck': {
      const tr = findTruck(ref.id)
      return tr ? [tr.id, truckStatus(tr).label] : null
    }
    case 'forklift': {
      const f = findForklift(ref.id)
      return f ? [f.id, forkliftStatus(f, true).label] : null
    }
    case 'pallet': {
      const p = findPallet(ref.id)
      return p ? [p.id, productName(p.product)] : null
    }
    case 'dock': {
      const d = findDock(ref.id)
      return d ? [bayName(d.label), dockStatus(d).label] : null
    }
    case 'charger': {
      const c = findCharger(ref.id)
      return c ? [c.label, chargerStatus(c).label] : null
    }
    case 'container': {
      const c = findContainer(ref.id)
      return c ? [c.id.split(' ')[0], t(c.status)] : null
    }
    case 'site': {
      const s = SITES[ref.id as SiteId]
      return s ? [s.id, s.name] : null
    }
  }
}

/** The parameters of a line as they are read: a bay by its name in the reader's language. */
const named = <P extends { dock?: unknown }>(params: P): P => (typeof params.dock === 'string' ? { ...params, dock: bayName(params.dock) } : params)

/** Words an activity-feed entry from its code and parameters. */
export function eventText(e: OpsEvent): string {
  const p = named(e.params)
  switch (e.code) {
    case 'truck.inbound':
      return t('{truck} ({carrier}) is inbound to {site} · {dock}', { ...p, carrier: isCarrier(p.carrier) ? CARRIERS[p.carrier].name : p.carrier })
    case 'truck.gate':
      return t('{truck} is checking in at the {site} gate', p)
    case 'truck.docked':
      return t('{truck} docked at {dock} · {site}', p)
    case 'truck.left':
      return t(p.flow === 'outbound' ? '{truck} left {dock} · {site} — {done} pallets loaded' : '{truck} left {dock} · {site} — {done} pallets unloaded', p, Number(p.done))
    case 'truck.held':
      return t('{truck} will be held at the {site} gate', p)
    case 'truck.released':
      return t('{truck} released from the {site} gate', p)
    case 'truck.early':
      return t('{truck} cleared to leave early · {done}/{total} pallets moved', p, Number(p.total))
    case 'stock.low':
      return lowStock(p)
    case 'dock.closed':
      return t('{dock} · {site} closed to new trucks', p)
    case 'dock.reopened':
      return t('{dock} · {site} reopened', p)
    case 'forklift.rest':
      return t('{forklift} sent to charge until full · {site}', p)
    case 'forklift.recall':
      return t('{forklift} back on call · {site}', p)
  }
}

// The product is the stock's, not the sentence's subject, so a plural name ("Nitrile Gloves") reads as well as a
// singular one.
const lowStock = (p: Record<string, string | number>) =>
  t('{product} stock is low at {site} · {units} units', { ...p, product: isProduct(p.product) ? productName(p.product) : p.product }, Number(p.units))

/** Words an alert from its code and parameters. */
export function alertText(a: Alert): string {
  const p = named(a.params)
  switch (a.code) {
    case 'link.offline':
      return t('Connection to the backend is down — the view may be out of date')
    case 'truck.held':
      return t('{truck} is being held at the {site} gate', p)
    case 'truck.late': {
      const text = t('{truck} is {minutes} min late for {site}', p)
      return p.reason ? `${text} · ${reasonText(String(p.reason))}` : text
    }
    case 'truck.stalled':
      return t('{truck} at {dock} · {site} has no forklift working on it', p)
    case 'dock.closed':
      return t('{dock} · {site} is closed to new trucks', p)
    case 'forklift.battery':
      return t('{forklift} is down to {battery}% battery · {site}', p)
    case 'stock.low':
      return lowStock(p)
    case 'site.full':
      return t('{site} is {pct}% full', p)
    case 'custom':
      // A deployment's own alert brings its wording; a translation is used if one has been registered for it.
      return a.text ? t(a.text) : a.id
  }
}
