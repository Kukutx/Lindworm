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

/** The least width, in px, of a bar the chart's edge cuts: its end shows, and the keyboard's ring has a bar to go round. */
export const CUT_LEAST = 12

/**
 * Where a visit from `from` to `to` (clock minutes) is drawn on a chart of the `span` minutes from `t0`, as CSS, and
 * which edge of the chart cuts it. A bar inside the chart runs from its start to its end, at least 3 px wide. One the
 * edge cuts runs off it, its corners there square, and is at least `CUT_LEAST` px wide, as a calendar draws a short
 * event, so that it is not a sliver; it stops 2 px short of the row's bar beside it (`beside`: the next bar's start
 * or the one before's end), if that is nearer.
 */
export function barPlace(from: number, to: number, t0: number, span: number, beside?: number) {
  const share = (minutes: number) => (Math.max(0, Math.min(span, minutes)) / span) * 100
  const width = `${((Math.min(t0 + span, to) - Math.max(t0, from)) / span) * 100}%`
  const cut: 'left' | 'right' | null = from < t0 && to < t0 + span ? 'left' : to > t0 + span && from > t0 ? 'right' : null
  const room = beside === undefined ? null : cut === 'left' ? share(beside - t0) : share(t0 + span - beside)
  const least = cut ? (room === null ? `${CUT_LEAST}px` : `min(${CUT_LEAST}px, calc(${room}% - 2px))`) : 3
  const style = cut === 'right' ? { right: 0, width, minWidth: least } : { left: `${share(from - t0)}%`, width, minWidth: least }
  return { style, cut }
}

/** Whether the visit whose details are open is drawn on one of the rows (a past visit, inside the window). */
export function visitDrawn(open: string | null, rows: readonly (readonly Bar[])[]): boolean {
  return open !== null && rows.some((row) => row.some((b) => b.key === open && b.kind === 'past'))
}
