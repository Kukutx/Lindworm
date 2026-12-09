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

/** A bar shows its truck's running number, which tells the bars apart; the full id is in its title. */
const short = (id: string) => /\d+$/.exec(id)?.[0] ?? id

function barsFor(dock: Dock, now: number): Bar[] {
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

/**
 * The bays of a site against the clock: who was on each, who is there now and
 * until about when, and who is booked next.
 */
export function DockTimeline({ docks, legend = true }: { docks: Dock[]; legend?: boolean }) {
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
    <div className="relative shrink-0 pb-[2px]" style={{ paddingLeft: LABEL_W }}>
      <div className="absolute inset-y-0 right-0" style={{ left: LABEL_W }}>
        {ticks.map((m) => (
          <span key={m} className="absolute inset-y-0 border-l border-line" style={{ left: pct(m) }} />
        ))}
        <span className="absolute inset-y-0 w-px bg-brand" style={{ left: pct(now) }} />
      </div>
      {/* The clock stays in view while the rows, their names too, scroll under it. */}
      <div className="timeline-head sticky top-0 z-[3]" style={{ marginLeft: -LABEL_W, paddingLeft: LABEL_W }}>
        <div className="relative h-[15px] @max-[600px]:h-[18px]">
          {ticks.map((m) => (
            // A half hour the "now" label would cover is left out.
            <span
              key={m}
              className={cx('tnum absolute top-0 ml-[3px] text-[9px] leading-none text-mute @max-[600px]:text-[10.5px]', Math.abs(m - now) < 14 && 'invisible', Math.abs(m - now) < 16 && '@max-[600px]:invisible')}
              style={{ left: pct(m) }}
            >
              {fmtClock(m)}
            </span>
          ))}
          <span className="tnum absolute top-0 ml-[-14px] rounded-[4px] bg-brand px-[3px] py-[1.5px] text-[8.5px] leading-none font-bold text-white @max-[600px]:ml-[-17px] @max-[600px]:text-[10.5px]" style={{ left: pct(now) }}>
            {fmtClock(now)}
          </span>
        </div>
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
                      aria-label={b.title}
                      onClick={() => select(b.ref)}
                      onPointerEnter={() => setHover(b.ref)}
                      onPointerLeave={() => setHover(null)}
                      className={cx(
                        'timeline-bar @container absolute z-[1] h-[15px] overflow-hidden rounded-[4px] px-[4px] text-left text-[9px] leading-[15px] font-semibold whitespace-nowrap @max-[600px]:h-[24px] @max-[600px]:rounded-[5px] @max-[600px]:text-[10.5px] @max-[600px]:leading-[24px]',
                        b.kind === 'past' && 'timeline-bar--past',
                        b.kind === 'booked' && 'timeline-bar--booked',
                        chosen && 'ring-2 ring-brand ring-offset-1 ring-offset-card',
                      )}
                      // Past visits are washed out and take the theme's text colour (see the stylesheet); on a carrier's own colour, white or dark, whichever reads.
                      style={{ left: pct(b.from), width: width(b.from, b.to), minWidth: 3, '--bar': b.color, color: b.kind === 'past' ? undefined : textOn(b.color) } as React.CSSProperties}
                    >
                      {/* A booked visit is hatched; its id sits on a solid patch of the colour so the stripes do not run through it.
                          A bar too short for a few letters shows none; its title still names it. */}
                      <span className={cx('inline-block max-w-full truncate align-top @max-[34px]:hidden', b.kind === 'booked' && 'timeline-bar__tag')}>
                        {short(b.label)}
                      </span>
                    </button>
                  )
                })}
            </div>
          </Fragment>
        )
      })}
      {legend && <TimelineKey className="mt-[8px] text-[11px]" />}
    </div>
  )
}

/** What the bars' fills mean; their colours are the carriers'. */
export function TimelineKey({ className }: { className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-x-[12px] gap-y-[2px] text-mute', className)}>
      <Key kind="now">{t('On the bay')}</Key>
      <Key kind="booked">{t('Booked')}</Key>
      <Key kind="past">{t('Left')}</Key>
      <span>{t('Colour shows the carrier')}</span>
    </div>
  )
}

function Key({ kind, children }: { kind: Bar['kind']; children: string }) {
  return (
    <span className="flex items-center gap-[4px]">
      <span
        className={cx('timeline-bar inline-block h-[8px] w-[14px] rounded-[2px]', kind === 'past' && 'timeline-bar--past', kind === 'booked' && 'timeline-bar--booked')}
        style={{ '--bar': 'var(--color-brand)' } as React.CSSProperties}
      />
      {children}
    </span>
  )
}
