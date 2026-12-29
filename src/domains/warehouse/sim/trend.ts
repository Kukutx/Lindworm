import { SITE_ORDER } from '../data/sites'
import type { SiteId } from '../types'
import { world } from './world'

/**
 * How the headline numbers have moved, from what this view has itself seen.
 * Nothing here is made up: a change is the difference between a number now
 * and the same number read earlier, and it always comes with when that was.
 */
export interface Kpis {
  /** Pallets in stock. */
  stock: number
  /** Trucks on a bay or pulling onto one. */
  onSite: number
  /** On-time delivery, percent. */
  onTime: number
}

export interface Change {
  /** Clock minute of the earlier reading. */
  since: number
  /** Now minus then, in the units shown: whole pallets and trucks, tenths of a percent. */
  stock: number
  onSite: number
  onTime: number
}

/** How far back a change is measured, in clock minutes. */
export const TREND_MINUTES = 60

export interface Reading {
  at: number
  sites: Partial<Record<SiteId, Kpis>>
}

const readings: Reading[] = []

export function kpisOf(id: SiteId): Kpis {
  return {
    stock: world.sites[id].stock,
    onSite: world.trucks.filter((t) => t.siteId === id && (t.phase === 'working' || t.phase === 'docking')).length,
    onTime: world.sites[id].onTime,
  }
}

/** Several sites as one: stock and trucks add up, on-time is their average. */
export function totalOf(ids: readonly SiteId[], read: (id: SiteId) => Kpis | undefined = kpisOf): Kpis | undefined {
  const list = ids.map(read)
  if (!list.length || list.some((k) => !k)) return undefined
  const sum = (f: (k: Kpis) => number) => (list as Kpis[]).reduce((a, k) => a + f(k), 0)
  return { stock: sum((k) => k.stock), onSite: sum((k) => k.onSite), onTime: sum((k) => k.onTime) / list.length }
}

export function resetTrend() {
  readings.length = 0
}

/** The readings themselves, to keep and to put back with the world they belong to. A reading never changes once taken. */
export const allReadings = {
  read: (): Reading[] => readings.slice(),
  write(all: readonly Reading[]) {
    readings.length = 0
    readings.push(...all)
  },
}

/**
 * Call every frame. Takes one reading per clock minute, and only while the
 * numbers are real: the demo, or a backend the view is in step with (not
 * while connecting, when the world still holds the demo's numbers).
 */
export function recordTrend() {
  if (world.link !== 'demo' && world.link !== 'live') return
  const minute = Math.floor(world.clock)
  const last = readings[readings.length - 1]
  if (last && minute === last.at) return
  // A clock that went back (a backend that started its day again) makes earlier readings meaningless.
  if (last && minute < last.at) readings.length = 0
  const sites: Reading['sites'] = {}
  for (const id of SITE_ORDER) sites[id] = kpisOf(id)
  readings.push({ at: minute, sites })
  while (readings[0].at < minute - TREND_MINUTES) readings.shift()
}

const tenths = (n: number) => Math.round(n * 10)

/** How these sites have moved since the earliest reading of the last hour; undefined before there is one. */
export function changeOf(ids: readonly SiteId[]): Change | undefined {
  const first = readings[0]
  const then = first && totalOf(ids, (id) => first.sites[id])
  const now = totalOf(ids)
  if (!then || !now) return undefined
  return {
    since: first.at,
    stock: Math.round(now.stock) - Math.round(then.stock),
    onSite: now.onSite - then.onSite,
    onTime: (tenths(now.onTime) - tenths(then.onTime)) / 10,
  }
}
