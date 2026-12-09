import { Fragment } from 'react'
import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { bookingsOf, visitsOf } from '../../sim/history'
import { fmtClock, truckMinutesLeft } from '../../sim/view'
import { findTruck, world } from '../../sim/world'
import { useStore } from '../../store/useStore'
import type { Dock, EntityRef } from '../../types'
import { textOn } from './contrast'
import { cx } from './cx'

/** Minutes shown either side of now. */
const BACK = 70
const AHEAD = 30
const SPAN = BACK + AHEAD
const LABEL_W = 46
const ROW_H = 25
const HEAD_H = 15

interface Bar {
  key: string
  from: number
  to: number
  color: string
  label: string
  title: string
  ref: EntityRef
  kind: 'past' | 'now' | 'booked'
}

function barsFor(dock: Dock, now: number): Bar[] {
  const bars: Bar[] = []
  const dockRef: EntityRef = { kind: 'dock', id: dock.id }
  for (const v of visitsOf(dock.id)) {
    const live = v.end === null
    const truck = live ? findTruck(v.truckId) : undefined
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

/**
 * The bays of a site against the clock: who was on each, who is there now and
 * until about when, and who is booked next.
 */
export function DockTimeline({ docks }: { docks: Dock[] }) {
  const select = useStore((s) => s.select)
  const setHover = useStore((s) => s.setHover)
  const selection = useStore((s) => s.selection)
  const now = world.clock
  const several = new Set(docks.map((d) => d.siteId)).size > 1
  const t0 = now - BACK
  const pct = (minute: number) => `${(Math.max(0, Math.min(SPAN, minute - t0)) / SPAN) * 100}%`
  const width = (from: number, to: number) => `${((Math.min(t0 + SPAN, to) - Math.max(t0, from)) / SPAN) * 100}%`

  // Grid lines on the half hour.
  const ticks: number[] = []
  for (let m = Math.ceil(t0 / 30) * 30; m <= t0 + SPAN; m += 30) ticks.push(m)

  return (
    <div className="relative shrink-0 pt-[15px] pb-[2px] @max-[600px]:pt-[18px]" style={{ paddingLeft: LABEL_W }}>
      <div className="absolute inset-y-0 right-0" style={{ left: LABEL_W }}>
        {ticks.map((m) => (
          <span key={m} className="absolute inset-y-0 border-l border-line" style={{ left: pct(m) }}>
            {/* On a phone the larger "now" label would sit on a half hour close to it. */}
            <span className={cx('tnum absolute top-0 left-[3px] text-[9px] leading-none text-mute @max-[600px]:text-[10.5px]', Math.abs(m - now) < 16 && '@max-[600px]:invisible')}>{fmtClock(m)}</span>
          </span>
        ))}
        <span className="absolute inset-y-0 w-px bg-brand" style={{ left: pct(now) }}>
          <span className="tnum absolute top-0 left-[-14px] z-[2] rounded-[4px] bg-brand px-[3px] py-[1.5px] text-[8.5px] leading-none font-bold text-white @max-[600px]:left-[-17px] @max-[600px]:text-[10.5px]">{fmtClock(now)}</span>
        </span>
      </div>

      {docks.map((dock, i) => {
        const on = selection?.kind === 'dock' && selection.id === dock.id
        // Bays of several sites share labels, so each site's rows get its code above them.
        const head = several && docks[i - 1]?.siteId !== dock.siteId
        return (
          <Fragment key={dock.id}>
            {head && (
              <div className="relative" style={{ height: HEAD_H }}>
                <span className="tnum absolute bottom-0 text-[10px] font-semibold text-mute @max-[600px]:text-[11px]" style={{ left: -LABEL_W }}>
                  {dock.siteId}
                </span>
              </div>
            )}
            <div className="relative flex items-center border-b border-line last:border-b-0 @max-[600px]:!h-[36px]" style={{ height: ROW_H }}>
              <button
                className={cx('tnum absolute truncate text-left text-[10.5px] font-bold @max-[600px]:py-[8px] @max-[600px]:text-[11.5px]', on ? 'text-brand-ink' : dock.closed ? 'text-mute line-through' : 'text-ink')}
                style={{ left: -LABEL_W, width: LABEL_W - 4 }}
                onClick={() => select({ kind: 'dock', id: dock.id })}
                title={dock.closed ? t('Closed to new trucks') : dock.label}
              >
                {dock.label}
              </button>
              {barsFor(dock, now)
                .filter((b) => b.to > t0 && b.from < t0 + SPAN)
                .map((b) => {
                  const chosen = selection?.kind === b.ref.kind && selection.id === b.ref.id && b.ref.kind === 'truck'
                  return (
                    <button
                      key={b.key}
                      title={b.title}
                      onClick={() => select(b.ref)}
                      onPointerEnter={() => setHover(b.ref)}
                      onPointerLeave={() => setHover(null)}
                      className={cx(
                        'timeline-bar absolute z-[1] h-[15px] overflow-hidden rounded-[4px] px-[4px] text-left text-[9px] leading-[15px] font-semibold whitespace-nowrap @max-[600px]:h-[24px] @max-[600px]:rounded-[5px] @max-[600px]:text-ellipsis @max-[600px]:text-[10.5px] @max-[600px]:leading-[24px]',
                        b.kind === 'past' && 'timeline-bar--past',
                        b.kind === 'booked' && 'timeline-bar--booked',
                        chosen && 'ring-2 ring-brand ring-offset-1 ring-offset-card',
                      )}
                      // Past visits are washed out and take the theme's text colour (see the stylesheet); on a carrier's own colour, white or dark, whichever reads.
                      style={{ left: pct(b.from), width: width(b.from, b.to), minWidth: 3, '--bar': b.color, color: b.kind === 'past' ? undefined : textOn(b.color) } as React.CSSProperties}
                    >
                      {/* A booked visit is hatched; its id sits on a solid patch of the colour so the stripes do not run through it. */}
                      {b.kind === 'booked' ? <span className="timeline-bar__tag">{b.label}</span> : b.label}
                    </button>
                  )
                })}
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}
