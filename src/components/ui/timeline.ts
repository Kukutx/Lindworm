import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { bookingsOf, minutesOnBay, visitsOf } from '../../sim/history'
import { fmtTime, palletsMoved, truckMinutesLeft } from '../../sim/view'
import { findTruck } from '../../sim/world'
import type { Dock, EntityRef } from '../../types'

/** One visit of a truck to a bay, as the dock timeline draws it. */
export interface Bar {
  key: string
  from: number
  to: number
  color: string
  label: string
  /** What the bar shows: see `short`. */
  tag: string
  title: string
  ref: EntityRef
  kind: 'past' | 'now' | 'booked'
}

/**
 * A truck's running number, where its id is a prefix and a number ("TRK-2051"
 * gives "2051"): it tells the bars apart in less room. Any other id stays whole.
 */
export const short = (id: string) => /^[A-Za-z]+[-_ ]?(\d+)$/.exec(id)?.[1] ?? id

/** The bars of one bay: the visits on record, the truck on it now and the trucks booked onto it. */
export function barsFor(dock: Dock, now: number): Bar[] {
  const bars: Bar[] = []
  const dockRef: EntityRef = { kind: 'dock', id: dock.id }
  for (const v of visitsOf(dock.id)) {
    const live = v.end === null
    // A truck that has left opens itself while it is still about; once gone, its bay.
    const truck = findTruck(v.truckId)
    // A truck still on the bay, or reversing onto it, runs to its estimated finish.
    const to = live ? now + (truck ? minutesOnBay(truck, truckMinutesLeft) : 1) : v.end!
    const carrier = CARRIERS[v.carrier]
    bars.push({
      key: `${v.truckId}:${Math.round(v.start)}`,
      from: v.start,
      to,
      color: carrier.color,
      label: v.truckId,
      tag: '',
      title: `${v.truckId} · ${carrier.name} · ${fmtTime(v.start)}–${live ? `~${fmtTime(to)}` : fmtTime(to)} · ${palletsMoved(v.flow, v.pallets, v.total)}`,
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
      tag: '',
      title: `${b.truck.id} · ${carrier.name} · ${t('ETA {time}', { time: fmtTime(b.start) })}`,
      ref: { kind: 'truck', id: b.truck.id },
      kind: 'booked',
    })
  }
  // The number alone, unless two of this bay's trucks share it: those show their whole ids.
  const ids = new Map<string, Set<string>>()
  for (const bar of bars) ids.set(short(bar.label), (ids.get(short(bar.label)) ?? new Set()).add(bar.label))
  for (const bar of bars) bar.tag = ids.get(short(bar.label))!.size > 1 ? bar.label : short(bar.label)
  return bars
}
