import { X } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { visitsOf } from '../../sim/history'
import { fmtTime, visitText } from '../../sim/view'
import { findTruck, world } from '../../sim/world'
import { useStore } from '../../store/useStore'
import type { Dock } from '../../types'
import { textOn } from './contrast'
import { cx } from './cx'
import { barsFor, type Bar } from './timeline'

/** Minutes shown either side of now. */
const BACK = 70
const AHEAD = 30
const SPAN = BACK + AHEAD
const LABEL_W = 46
const ROW_H = 27
const HEAD_H = 15
/** A bay's row, the first line of its grid; on a phone a finger's height, and so are its bars' and its name's targets. */
const ROW = 'border-b border-line [grid-area:1/1/2/2] phone:!h-[44px]'
/** Drawn on the row: centred above its line, or the line's whole height on a phone. */
const ON_ROW = 'absolute top-0 my-auto [grid-area:1/1/2/2] phone:h-auto'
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

/**
 * The bays of a site against the clock: who was on each, who is there now and
 * until about when, and who is booked next.
 */
export function DockTimeline({ docks, legend = true }: { docks: Dock[]; legend?: boolean }) {
  const select = useStore((s) => s.select)
  const setHover = useStore((s) => s.setHover)
  const selection = useStore((s) => s.selection)
  // The visit that is over whose details are open under its bay, by its bar's key: one at a time.
  const [open, setOpen] = useState<string | null>(null)
  const bars = useRef(new Map<string, HTMLButtonElement>())
  // The bay whose visit is open, and the chart, to give the focus back to that bay if the details go away.
  const openBay = useRef<string | null>(null)
  const chart = useRef<HTMLDivElement>(null)
  // The details' element id: a bay's own id has spaces and colons, which an id reference cannot hold.
  const detailsId = `${useId()}visit`
  /** Closes the details from the keyboard, back on the bar that opened them, before Esc clears the selection. */
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open || !drawn) return
    e.stopPropagation()
    bars.current.get(open)?.focus()
    setOpen(null)
  }
  const now = world.clock
  const several = new Set(docks.map((d) => d.siteId)).size > 1
  const t0 = now - BACK
  const pct = (minute: number) => `${(Math.max(0, Math.min(SPAN, minute - t0)) / SPAN) * 100}%`
  const rows = docks.map((dock) => barsFor(dock, now).filter((b) => b.to > t0 && b.from < t0 + SPAN))
  const drawn = visitDrawn(open, rows)
  // The visit can leave the window, or its site the list, while its details are open: they close, and a focus they
  // held goes to its bay's name instead of the page.
  useEffect(() => {
    if (open === null || drawn) return
    setOpen(null)
    if (document.activeElement && document.activeElement !== document.body) return
    const bay = openBay.current
    if (bay) for (const el of chart.current?.querySelectorAll<HTMLButtonElement>('[data-bay]') ?? []) if (el.dataset.bay === bay) el.focus()
  }, [open, drawn])

  // Grid lines on the half hour.
  const ticks: number[] = []
  for (let m = Math.ceil(t0 / 30) * 30; m <= t0 + SPAN; m += 30) ticks.push(m)

  return (
    <>
      <div ref={chart} className="relative shrink-0 pb-[2px]" style={{ paddingLeft: LABEL_W }}>
        <div className="absolute inset-y-0 right-0" style={{ left: LABEL_W }}>
          {ticks.map((m) => (
            <span key={m} className="absolute inset-y-0 border-l border-line" style={{ left: pct(m) }} />
          ))}
          <span className="absolute inset-y-0 w-px bg-brand" style={{ left: pct(now) }} />
        </div>
        {/* The clock stays in view while the rows, their names too, scroll under it. */}
        <div className="timeline-head sticky top-0 z-[3]" style={{ marginLeft: -LABEL_W, paddingLeft: LABEL_W }}>
          <div className="relative h-[16px] phone:h-[18px]">
            {ticks.map((m) => (
              // A half hour the "now" label would cover is left out.
              <span
                key={m}
                className={cx('tnum absolute top-0 ml-[3px] text-[10px] leading-none text-mute phone:text-[10.5px]', Math.abs(m - now) < 14 && 'invisible', Math.abs(m - now) < 16 && 'phone:invisible')}
                style={{ left: pct(m) }}
              >
                {fmtTime(m)}
              </span>
            ))}
            <span className="tnum absolute top-0 ml-[-14px] rounded-[4px] bg-brand px-[3px] py-[1.5px] text-[9px] leading-none font-bold text-white phone:ml-[-17px] phone:text-[10.5px]" style={{ left: pct(now) }}>
              {fmtTime(now)}
            </span>
          </div>
        </div>

        {docks.map((dock, i) => {
          const on = selection?.kind === 'dock' && selection.id === dock.id
          // Bays of several sites share labels, so each site's rows get its code above them.
          const head = several && docks[i - 1]?.siteId !== dock.siteId
          const shown = rows[i]
          const details = shown.find((b) => b.key === open && b.kind === 'past')
          // The last row has no line under it, unless its details are open there.
          const line = i < docks.length - 1 || !!details
          const above = line ? 'bottom-[1px]' : 'bottom-0'
          const bay = (
            <button
              data-bay={dock.id}
              className={cx('tnum h-fit truncate text-left text-[10.5px] font-bold phone:text-[11.5px]', ON_ROW, above, on ? 'text-brand-ink' : dock.closed ? 'text-mute line-through' : 'text-ink')}
              style={{ left: -LABEL_W, width: LABEL_W - 4 }}
              onClick={() => select({ kind: 'dock', id: dock.id })}
              title={dock.closed ? t('Closed to new trucks') : dock.label}
            >
              {dock.label}
            </button>
          )
          const bar = (b: Bar) => {
            const chosen = selection?.kind === b.ref.kind && selection.id === b.ref.id && b.ref.kind === 'truck'
            // A visit that is over has no card of its own: its bar opens its details under the row. The others
            // open their truck, whose card has them.
            const past = b.kind === 'past'
            const booked = b.kind === 'booked'
            // Cut by the chart's edge, the bar is drawn at least a few px wide, short of the row's bar beside it.
            const after = shown.filter((o) => o.from > b.from).map((o) => o.from)
            const before = shown.filter((o) => o.to < b.to).map((o) => o.to)
            const { style, cut } = barPlace(b.from, b.to, t0, SPAN, b.from < t0 ? (after.length ? Math.min(...after) : undefined) : before.length ? Math.max(...before) : undefined)
            // Square where it runs off the chart.
            const square = cut === 'left' ? 'rounded-l-none phone:rounded-l-none' : cut === 'right' ? 'rounded-r-none phone:rounded-r-none' : null
            return (
              <button
                key={b.key}
                ref={(el) => {
                  if (el) bars.current.set(b.key, el)
                  else bars.current.delete(b.key)
                }}
                title={b.title}
                aria-label={b.title}
                aria-expanded={past ? open === b.key : undefined}
                aria-controls={past && open === b.key ? detailsId : undefined}
                onClick={() => {
                  if (!past) return select(b.ref)
                  openBay.current = dock.id
                  setOpen(open === b.key ? null : b.key)
                }}
                onKeyDown={escape}
                onPointerEnter={() => setHover(b.ref)}
                onPointerLeave={() => setHover(null)}
                className={cx('@container z-[1] flex h-[18px] items-center rounded-[4px] phone:rounded-[5px]', ON_ROW, above, square)}
                style={style}
              >
                <span
                  className={cx(
                    'timeline-bar block h-[18px] w-full overflow-hidden rounded-[4px] px-[4px] text-left text-[10.5px] leading-[18px] font-semibold whitespace-nowrap phone:h-[24px] phone:rounded-[5px] phone:leading-[24px]',
                    square,
                    past && 'timeline-bar--past',
                    booked && 'timeline-bar--booked',
                    (chosen || open === b.key) && 'ring-2 ring-brand ring-offset-1 ring-offset-card',
                  )}
                  // Past visits are washed out and take the theme's text colour (see the stylesheet); on a carrier's own colour, white or dark, whichever reads.
                  style={{ '--bar': b.color, color: past ? undefined : textOn(b.color) } as React.CSSProperties}
                >
                  {/* A booked visit is hatched; its id sits on a solid patch of the colour so the stripes do not run through it,
                      a patch 4 px wider than the text, so its bar needs as much more room. The whole id where it fits, else
                      the number; a bar too short for a few letters shows none, its title still names it. */}
                  <span className={cx('inline-block max-w-full truncate align-top', booked ? 'timeline-bar__tag @max-[40px]:hidden' : '@max-[36px]:hidden')}>
                    {b.tag === b.label ? (
                      b.tag
                    ) : (
                      <>
                        <span className={booked ? 'hidden @min-[68px]:inline' : 'hidden @min-[64px]:inline'}>{b.label}</span>
                        <span className={booked ? '@min-[68px]:hidden' : '@min-[64px]:hidden'}>{b.tag}</span>
                      </>
                    )}
                  </span>
                </span>
              </button>
            )
          }
          return (
            <Fragment key={dock.id}>
              {head && (
                <div className="relative" style={{ height: HEAD_H }}>
                  <span className="tnum absolute bottom-0 text-[10px] font-semibold text-mute phone:text-[11px]" style={{ left: -LABEL_W }}>
                    {dock.siteId}
                  </span>
                </div>
              )}
              {/* One parent, open or not, so a bar keeps its element, and the keyboard focus on it, as the details come and
                  go. The details follow their bar for the keyboard, before the row's later bars, and lie under the row on
                  screen: the bars are drawn on the row's line of the grid. */}
              <div className="relative grid">
                <div className={cx(ROW, !line && 'border-b-0')} style={{ height: ROW_H }} aria-hidden />
                {bay}
                {shown.flatMap((b) =>
                  b === details
                    ? [
                        bar(b),
                        <VisitDetails
                          key={`${b.key} details`}
                          id={detailsId}
                          className="[grid-area:2/1]"
                          dock={dock}
                          bar={b}
                          onKeyDown={escape}
                          onClose={() => {
                            bars.current.get(b.key)?.focus()
                            setOpen(null)
                          }}
                        />,
                      ]
                    : [bar(b)],
                )}
              </div>
            </Fragment>
          )
        })}
      </div>
      {/* Below the chart, clear of its grid lines. */}
      {legend && <TimelineKey className="mt-[8px] text-[11px]" />}
    </>
  )
}

/** Whether the visit whose details are open is drawn on one of the rows (a past visit, inside the window). */
export function visitDrawn(open: string | null, rows: readonly (readonly Bar[])[]): boolean {
  return open !== null && rows.some((row) => row.some((b) => b.key === open && b.kind === 'past'))
}

/**
 * A visit that is over, opened from its bar: the truck and its carrier, when it was on the bay and how far its
 * work got, and the truck itself while it is still about. The bar's tooltip says the same to a mouse; this is
 * for a finger and the keyboard too.
 */
export function VisitDetails({ id, className, dock, bar, onClose, onKeyDown }: { id: string; className?: string; dock: Dock; bar: Bar; onClose: () => void; onKeyDown: (e: KeyboardEvent) => void }) {
  const select = useStore((s) => s.select)
  const box = useRef<HTMLDivElement>(null)
  const visit = visitsOf(dock.id).find((v) => v.truckId === bar.label && v.start === bar.from)
  const truck = findTruck(bar.label)
  // Brought into view as it opens, under a bay at the foot of a scrolling list. In a block: current browsers return a
  // promise from scrollIntoView, which an effect would take for its clean-up and call.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  if (!visit) return null
  return (
    <div
      ref={box}
      id={id}
      role="group"
      aria-label={bar.label}
      onKeyDown={onKeyDown}
      className={cx('relative z-[2] my-[4px] flex items-center gap-[9px] rounded-[10px] border border-line-2 bg-(--pop) py-[6px] pr-[4px] pl-[10px] shadow-seg phone:my-[6px] phone:py-[4px]', className)}
      style={{ marginLeft: -LABEL_W }}
    >
      <span className="carrier-dot h-[8px] w-[8px] shrink-0 rounded-full" style={{ '--dot': bar.color } as React.CSSProperties} aria-hidden />
      <span className="min-w-0 flex-1 leading-[1.35]">
        <span className="tnum block truncate text-[11px] font-semibold text-ink phone:text-[12px]">
          {visit.truckId} · {CARRIERS[visit.carrier].name}
        </span>
        <span className="tnum block truncate text-[10.5px] text-mute phone:text-[11.5px]">{visitText(visit)}</span>
      </span>
      {truck && (
        <button
          onClick={() => select({ kind: 'truck', id: truck.id })}
          className="h-[24px] shrink-0 rounded-[7px] px-[8px] text-[11px] font-semibold text-brand-ink hover:bg-hover phone:h-[44px] phone:text-[12px]"
        >
          {t('Show truck')}
        </button>
      )}
      <button
        title={t('Close')}
        aria-label={t('Close')}
        onClick={onClose}
        className="grid h-[24px] w-[24px] shrink-0 place-items-center rounded-[7px] text-ink-2 hover:bg-hover phone:h-[44px] phone:w-[44px]"
      >
        <X size={13} strokeWidth={2.3} />
      </button>
    </div>
  )
}

/** What the bars' fills mean, drawn in grey: their colours are the carriers'. */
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
        style={{ '--bar': 'var(--color-mute)' } as React.CSSProperties}
      />
      {children}
    </span>
  )
}
