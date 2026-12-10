import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { bookingsOf, visitsOf } from '../../sim/history'
import { fmtClock, truckMinutesLeft } from '../../sim/view'
import { findTruck } from '../../sim/world'
import type { Dock, EntityRef } from '../../types'

/** One visit of a truck to a bay, as the dock timeline draws it. */
export interface Bar {
  key: string
  from: number
  to: number
  color: string
  label: string
  title: string
  ref: EntityRef
  kind: 'past' | 'now' | 'booked'
}

/** A bar shows its truck's running number, which tells the bars apart; the full id is in its title. */
export const short = (id: string) => /\d+$/.exec(id)?.[0] ?? id

/** The bars of one bay: the visits on record, the truck on it now and the trucks booked onto it. */
export function barsFor(dock: Dock, now: number): Bar[] {
  const bars: Bar[] = []
  const dockRef: EntityRef = { kind: 'dock', id: dock.id }
  for (const v of visitsOf(dock.id)) {
    const live = v.end === null
    // A truck that has left opens itself while it is still about; once gone, its bay.
    const truck = findTruck(v.truckId)
    // A truck still on the bay runs to its estimated finish.
    const to = live ? now + (truck ? Math.max(1, truckMinutesLeft(truck)) : 1) : v.end!
    const carrier = CARRIERS[v.carrier]
    bars.push({
      key: `${v.truckId}:${Math.round(v.start)}`,
      from: v.start,
      to,
      color: carrier.color,
      label: v.truckId,
      title: `${v.truckId} · ${carrier.name} · ${fmtClock(v.start)}–${live ? `~${fmtClock(to)}` : fmtClock(to)} · ${t('{a}/{b} pallets', { a: v.pallets, b: v.total })}`,
      ref: truck ? { kind: 'truck', id: v.truckId } : dockRef,
      kind: live ? 'now' : 'past',
    })
  }
  for (const b of bookingsOf(dock.id, truckMinutesLeft)) {
    const carrier = CARRIERS[b.truck.carrier]
    bars.push({
      key: `booked:${b.truck.id}`,
      from: b.start,
      to: b.end,
      color: carrier.color,
      label: b.truck.id,
      title: `${b.truck.id} · ${carrier.name} · ${t('ETA {time}', { time: fmtClock(b.start) })}`,
      ref: { kind: 'truck', id: b.truck.id },
      kind: 'booked',
    })
  }
  return bars
}
