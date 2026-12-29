import { CARRIERS } from '../data/catalog'
import { t } from '../../../i18n'
import { bookingsOf, minutesOnBay, visitsOf } from '../sim/history'
import { fmtTime, latenessText, palletsMoved, truckMinutesLeft, truckMinutesToBay } from '../sim/view'
import { findTruck } from '../sim/world'
import type { Dock, EntityRef } from '../types'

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
  for (const b of bookingsOf(dock.id, truckMinutesToBay)) {
    const late = latenessText(b.truck)
    const carrier = CARRIERS[b.truck.carrier]
    bars.push({
      key: `booked:${b.truck.id}`,
      from: b.start,
      to: b.end,
      color: carrier.color,
      label: b.truck.id,
      tag: '',
      title: `${b.truck.id} · ${carrier.name} · ${t('ETA {time}', { time: fmtTime(b.start) })}${late ? ` · ${late}` : ''}`,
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

/**
 * The least width, in px, of a bar the chart's edge cuts: its end shows, and the circle of 24 px round its middle
 * (WCAG 2.5.8) clears its bay's name, which ends 4 px before the chart.
 */
export const CUT_LEAST = 16

/** The least width, in px, of any bar: a short visit is still seen, and the keyboard's ring has a bar to go round. */
export const BAR_LEAST = 3

/**
 * The px a cut bar stops short of the bar beside it, so the two read as two: at its least width, its middle is then
 * 12 px from that bar too.
 */
export const CUT_GAP = 4

type Span = Pick<Bar, 'from' | 'to'>

/**
 * Where a visit from `from` to `to` (clock minutes) is drawn on a chart of the `span` minutes from `t0`, as CSS, and
 * which edge of the chart cuts it. A bar inside the chart runs from its start to its end, at least `BAR_LEAST` px wide.
 * One the edge cuts runs off it, its corners there square, and is at least `CUT_LEAST` px wide, as a calendar draws a
 * short event, so that it is not a sliver. It stops `CUT_GAP` px short of the bar beside it on its `row` (at the left
 * edge the next to start, at the right the last to end before it), if that is nearer, but is never narrower than any bar.
 */
export function barPlace({ from, to }: Span, row: readonly Span[], t0: number, span: number) {
  const share = (minutes: number) => (Math.max(0, Math.min(span, minutes)) / span) * 100
  const width = `${((Math.min(t0 + span, to) - Math.max(t0, from)) / span) * 100}%`
  const cut: 'left' | 'right' | null = from < t0 && to < t0 + span ? 'left' : to > t0 + span && from > t0 ? 'right' : null
  const beside = cut === 'left' ? Math.min(...row.filter((o) => o.from > from).map((o) => o.from)) : Math.max(...row.filter((o) => o.to < to).map((o) => o.to))
  const room = !Number.isFinite(beside) ? null : cut === 'left' ? share(beside - t0) : share(t0 + span - beside)
  const least = !cut ? BAR_LEAST : room === null ? `${CUT_LEAST}px` : `clamp(${BAR_LEAST}px, calc(${room}% - ${CUT_GAP}px), ${CUT_LEAST}px)`
  const style = cut === 'right' ? { right: 0, width, minWidth: least } : { left: `${share(from - t0)}%`, width, minWidth: least }
  return { style, cut }
}

/** Whether the visit whose details are open is drawn on one of the rows (a past visit, inside the window). */
export function visitDrawn(open: string | null, rows: readonly (readonly Bar[])[]): boolean {
  return open !== null && rows.some((row) => row.some((b) => b.key === open && b.kind === 'past'))
}
