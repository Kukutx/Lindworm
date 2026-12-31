import { Box, Crosshair, Pause, Play, Sun, X } from 'lucide-react'
import { useId, useMemo, type ReactNode } from 'react'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { fmtDay, fmtInt, fmtNum, fmtTime, sentences } from '../../i18n/format'
import { HOURS, MOST_TAKEN, TAKEN } from '../../scene/sunColors'
import { TRIAL, dayOf, drawMap, lookAt, middle, setDate, setTrial, settleTrial, sunNow, today, tryBuilding, useSun } from '../../store/sunStudy'
import { useLang, useStore } from '../../store/useStore'
import { LOOK, blockOf, hoursOf, litAt, stretches, type Daily, type Trial } from '../../twin/sunlight'
import { momentOf, sunAt } from '../../twin/sun'
import { cx } from './cx'
import { IconButton } from './primitives'
import { LeverRow } from './WhatIfCard'

/** Metres from floor to floor, for how many storeys a height is. */
const STOREY = 3.2
const hours = (n: number) => t('{n} h', { n: fmtNum(n, 1) })

/**
 * The sun over the place shown: a day and a time of it, how long a point has sun, and what a new building would take of
 * it. In the detail card's place; the scene is lit by what it says (`CameraRig`, `SunStudy`).
 */
export function SunCard() {
  useLang()
  const date = useSun((s) => s.date)
  const minutes = useSun((s) => s.minutes)
  const playing = useSun((s) => s.playing)
  const day = useMemo(() => dayOf(date), [date])
  const { sun } = sunNow({ date, minutes })
  const place = domain().sun!
  return (
    <>
      <div data-card-head className="flex items-start gap-[10px]">
        <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-warn-bg text-warn-ink">
          <Sun size={20} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 pt-[1px] leading-none">
          <div className="text-[10.5px] font-medium text-mute">{t('Sun and shade')}</div>
          <div className="tnum mt-[4px] truncate text-[15px] font-bold tracking-[-0.01em] text-ink">
            {fmtDay(date)}, {fmtTime(minutes)}
          </div>
          <div className="tnum mt-[5px] text-[11px] text-mute">{sun.altitude > 0 ? t('{n}° up in the {direction}', { n: Math.round(sun.altitude), direction: wayOf(sun.azimuth) }) : t('Below the horizon')}</div>
        </div>
        <div className="flex gap-[5px] phone:gap-[6px] touch:gap-[18px]">
          <IconButton title={playing ? t('Stop the day') : t('Play the day')} active={playing} onClick={() => useSun.setState({ playing: !playing })}>
            {playing ? <Pause size={13} strokeWidth={2.4} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} fill="currentColor" />}
          </IconButton>
          <IconButton title={t('Close')} onClick={() => useStore.getState().setSunStudy(false)}>
            <X size={14} strokeWidth={2.3} />
          </IconButton>
        </div>
      </div>

      <Arc date={date} minutes={minutes} day={day} />
      <Days date={date} />
      <PointHours day={day} minutes={minutes} />
      <Building />
      <Ground />
      <p className="border-t border-line pt-[8px] pb-[2px] text-[10.5px] leading-[1.4] text-mute phone:text-[11.5px]">
        {sentences(place.basis?.(), domain().land?.() ? t('Trees and clouds are not counted.') : t('Slopes, trees and clouds are not counted.'))}
      </p>
    </>
  )
}

const wayOf = (azimuth: number) => [t('north'), t('north-east'), t('east'), t('south-east'), t('south'), t('south-west'), t('west'), t('north-west')][Math.round(azimuth / 45) % 8]

const [W, H] = [300, 86]
/** Where the horizon lies in it. */
const LEVEL = H - 15

/** How high the sun stands through the day, between the shortest and the longest of the year; dragged along, it is the time. */
function Arc({ date, minutes, day }: { date: string; minutes: number; day: Daily }) {
  const { at, zone } = domain().sun!
  const id = useId()
  const year = date.slice(0, 4)
  const { band, curve, y } = useMemo(() => {
    const heights = (d: string) => Array.from({ length: 97 }, (_, i) => sunAt(momentOf({ date: d, zone }, i * 15, at), at).altitude)
    const [a, b, own] = [heights(`${year}-06-21`), heights(`${year}-12-21`), heights(date)]
    const most = Math.max(30, ...a, ...b)
    const y = (altitude: number) => LEVEL - (altitude / most) * (LEVEL - 8)
    const line = (list: number[]) => list.map((n, i) => `${((i / 96) * W).toFixed(1)} ${y(n).toFixed(1)}`)
    return { band: `M${line(a).join('L')}L${line(b).reverse().join('L')}Z`, curve: `M${line(own).join('L')}`, y }
  }, [date, year, at, zone])
  const { sun } = sunNow({ date, minutes })
  const x = (minutes / 1440) * W
  const up = sun.altitude > -0.8
  return (
    <div className="relative mt-[10px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-hidden rounded-[10px] bg-tile" aria-hidden>
        <defs>
          <clipPath id={`${id}up`}>
            <rect width={W} height={LEVEL} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}up)`}>
          <path d={band} className="fill-warn" opacity="0.13" />
          <path d={curve} fill="none" className="stroke-warn" strokeWidth="2" />
        </g>
        <line x1="0" x2={W} y1={LEVEL} y2={LEVEL} className="stroke-line-2" />
        {[6, 12, 18].map((h) => (
          <text key={h} x={(h / 24) * W} y={H - 4} textAnchor="middle" className="tnum fill-mute text-[8.5px]">
            {fmtTime(h * 60)}
          </text>
        ))}
        {day.rise !== null && day.set !== null && [day.rise, day.set].map((m, i) => <line key={i} x1={(m / 1440) * W} x2={(m / 1440) * W} y1={LEVEL - 3} y2={LEVEL + 3} className="stroke-warn" strokeWidth="2" />)}
        <line x1={x} x2={x} y1="6" y2={LEVEL} className="stroke-mute" strokeWidth="1" strokeDasharray="2 3" opacity="0.7" />
        <circle cx={x} cy={Math.min(LEVEL, y(sun.altitude))} r="6.5" className={cx('stroke-card', up ? 'fill-warn' : 'fill-faint')} strokeWidth="2.5" />
      </svg>
      <input type="range" aria-label={t('Time of day')} aria-valuetext={fmtTime(minutes)} min={0} max={1439} step={5} value={Math.round(minutes)} onChange={(e) => useSun.setState({ minutes: Number(e.target.value), playing: false })} className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0 peer" />
      <span className="pointer-events-none absolute inset-0 rounded-[10px] peer-focus-visible:ring-2 peer-focus-visible:ring-brand" />
      {day.rise !== null && day.set !== null && (
        <div className="tnum pointer-events-none absolute inset-x-[8px] top-[6px] flex justify-between text-[9.5px] text-mute">
          <span title={t('Sunrise')}>↑ {fmtTime(day.rise)}</span>
          <span title={t('Sunset')}>{fmtTime(day.set)} ↓</span>
        </div>
      )}
    </div>
  )
}

/** The days shadows are judged by, and any other. */
function Days({ date }: { date: string }) {
  const now = today().date
  const year = now.slice(0, 4)
  const days = [
    { date: now, label: t('Today') },
    { date: `${year}-03-20`, label: fmtDay(`${year}-03-20`) },
    { date: `${year}-06-21`, label: fmtDay(`${year}-06-21`) },
    { date: `${year}-12-21`, label: fmtDay(`${year}-12-21`) },
  ].filter((d, i, all) => all.findIndex((other) => other.date === d.date) === i)
  return (
    <div className="mt-[8px] flex gap-[6px]">
      <div role="group" aria-label={t('Day')} className="flex h-[28px] min-w-0 flex-1 rounded-[9px] bg-seg p-[2px] phone:h-[44px]">
        {days.map((d) => (
          <button key={d.date} aria-pressed={d.date === date} onClick={() => setDate(d.date)} className={cx('tnum flex-1 rounded-[7px] text-[11px] font-semibold whitespace-nowrap phone:text-[12.5px]', d.date === date ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}>
            {d.label}
          </button>
        ))}
      </div>
      <label className="relative grid w-[34px] shrink-0 place-items-center rounded-[9px] bg-seg text-ink-2 hover:text-ink focus-within:ring-2 focus-within:ring-brand phone:w-[44px]" title={t('Another day')}>
        <CalendarGlyph />
        <input type="date" aria-label={t('Another day')} value={date} onChange={(e) => setDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  )
}
const CalendarGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2.5 4.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12ZM2.5 6.7h11M5.5 1.7v2.6M10.5 1.7v2.6" />
  </svg>
)

function Section({ title, value, children }: { title: string; value?: ReactNode; children?: ReactNode }) {
  return (
    <section className="mt-[11px] border-t border-line pt-[9px] pb-[1px]">
      <div className="flex min-h-[20px] items-center justify-between gap-[8px] text-[11.5px] phone:text-[12.5px]">
        <h3 className="font-semibold text-ink">{title}</h3>
        {value}
      </div>
      {children}
    </section>
  )
}

const small = 'inline-flex h-[26px] items-center gap-[6px] rounded-[8px] bg-brand-50 px-[9px] text-[11px] font-semibold text-brand-ink hover:bg-brand-100 phone:h-[40px] phone:px-[12px] phone:text-[12.5px] touch:min-h-[40px]'

/** Hours of sun at the point picked, and when they are. */
function PointHours({ day, minutes }: { day: Daily; minutes: number }) {
  const point = useSun((s) => s.point)
  const trial = useSun((s) => s.trial)
  const waiting = useSun((s) => s.soon.point !== null)
  const known = point && domain().sun!.shade([point[0], point[2]])
  const shade = known === 'soon' ? null : known
  const before = useMemo(() => (shade && point ? litAt(shade, point, day) : null), [shade, point, day])
  const after = useMemo(() => (shade && point && before && trial ? litAt(shade, point, day, [blockOf(trial, domain().land?.())]) : before), [shade, point, day, before, trial])
  if (!domain().sun!.known()) return null
  if (waiting || known === 'soon')
    return <Section title={t('Hours of sun at the point')} value={<span role="status" className="text-mute">{t('Working it out')}</span>} />
  if (!point || !before || !after)
    return (
      <Section title={t('Hours of sun at a point')}>
        <div className="mt-[4px] flex items-center gap-[10px]">
          <p className="flex-1 text-[11px] leading-[1.4] text-mute phone:text-[12px]">{t('Click the ground or a roof.')}</p>
          <button className={small} onClick={() => lookAt(middle())}>
            <Crosshair size={13} strokeWidth={2.2} /> {t('Middle of the view')}
          </button>
        </div>
      </Section>
    )
  const [a, b] = [hoursOf(before), hoursOf(after)]
  const from = day.looks[0]?.minutes ?? 0
  const to = (day.looks[day.looks.length - 1]?.minutes ?? 1440) + LOOK
  const at = (m: number) => `${(((m - from) / (to - from)) * 100).toFixed(2)}%`
  const bar = ([start, end]: [number, number], color: string, key: string) => <span key={key} className={cx('absolute inset-y-0', color)} style={{ left: at(start), width: `${(((end - start) / (to - from)) * 100).toFixed(2)}%` }} />
  const lost = stretches(day, before.map((on, i) => on && !after[i]))
  const words = stretches(day, after).map(([s, e]) => `${fmtTime(s)}–${fmtTime(e)}`).join(', ')
  return (
    <Section
      title={t('Hours of sun at the point')}
      value={
        <span className="tnum font-semibold text-ink">
          {a !== b && <span className="font-medium text-mute">{hours(a)} → </span>}
          {hours(b)}
          {a !== b && <span className="ml-[6px] text-[10.5px] text-bad-ink">−{hours(a - b)}</span>}
        </span>
      }
    >
      <div role="img" aria-label={words || t('No sun that day')} className="relative mt-[6px] h-[12px] overflow-hidden rounded-[4px] bg-track">
        {stretches(day, after).map((s, i) => bar(s, 'bg-warn', `s${i}`))}
        {lost.map((s, i) => bar(s, 'bg-bad', `l${i}`))}
        {minutes > from && minutes < to && <span className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-ink" style={{ left: at(minutes) }} />}
      </div>
      <p className="tnum mt-[5px] text-[10.5px] leading-[1.4] text-mute phone:text-[11.5px]">
        {words || t('No sun that day')}
        {lost.length > 0 && ` · ${t('red: taken by the new building')}`}
      </p>
    </Section>
  )
}

/** A building that is not there yet: its size, and what it comes to. */
function Building() {
  const trial = useSun((s) => s.trial)
  if (!trial)
    return (
      <Section
        title={t('Try a building')}
        value={
          <button className={small} onClick={tryBuilding}>
            <Box size={13} strokeWidth={2.2} /> {t('Put one here')}
          </button>
        }
      />
    )
  const lever = (key: keyof typeof TRIAL, label: string, unit: (n: number) => string, step = 1) => (
    <LeverRow key={key} lever={{ key, label: () => label, unit, min: TRIAL[key][0], max: TRIAL[key][1], step, now: trial[key] }} value={trial[key]} onChange={(value) => setTrial({ ...useSun.getState().trial!, [key]: value } as Trial)} />
  )
  const metres = (n: number) => t('{n} m', { n: fmtInt(n) })
  const ground = trial.width * trial.depth
  const storeys = Math.max(1, Math.round(trial.height / STOREY))
  return (
    <Section
      title={t('New building')}
      value={
        <span className="flex gap-[6px]">
          <button className={small} onClick={() => { const [x, z] = middle(); setTrial({ ...trial, x, z }); settleTrial() }}>
            {t('Bring it here')}
          </button>
          <button className={small} onClick={() => setTrial(null)}>
            {t('Remove')}
          </button>
        </span>
      }
    >
      <p className="mt-[2px] mb-[4px] text-[10.5px] text-mute phone:text-[11.5px]">{t('Drag it over the ground.')}</p>
      {lever('height', t('Height'), (n) => `${metres(n)} · ${t('{n} storeys', { n: Math.max(1, Math.round(n / STOREY)) }, Math.max(1, Math.round(n / STOREY)))}`)}
      {lever('width', t('Width'), metres)}
      {lever('depth', t('Depth'), metres)}
      {lever('turn', t('Turned by'), (n) => `${fmtInt(n)}°`, 5)}
      <dl className="tnum mt-[4px] grid grid-cols-3 gap-[6px] text-[10.5px] text-mute phone:text-[11.5px]">
        {[
          [t('Footprint'), `${fmtInt(ground)} m²`],
          [t('Floor area'), `${fmtInt(ground * storeys)} m²`],
          [t('Volume'), `${fmtInt(ground * trial.height)} m³`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[8px] bg-tile px-[8px] py-[5px]">
            <dt>{label}</dt>
            <dd className="mt-[1px] text-[11.5px] font-semibold text-ink phone:text-[12.5px]">{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/** The hours of sun drawn on the ground, and what its colours are. */
function Ground() {
  const map = useSun((s) => s.map)
  const trying = useSun((s) => s.trial !== null)
  useSun((s) => s.drawn)
  const id = useId()
  const waiting = useSun((s) => s.soon.map !== null)
  if (!domain().sun!.known()) return null
  const on = map !== null || waiting
  const most = map ? [...map.hours].reduce((a, h) => (h > a ? h : a), 0) : 0
  return (
    <Section
      title={trying ? t('Sun taken from the ground') : t('Hours of sun on the ground')}
      value={
        <button id={id} role="switch" aria-checked={on} aria-label={t('Hours of sun on the ground')} onClick={() => { const { trial } = useSun.getState(); drawMap(on ? null : trial ? [trial.x, trial.z] : middle()) }} className={cx('relative h-[20px] w-[34px] shrink-0 rounded-full transition-colors touch:hit-area', on ? 'bg-brand' : 'bg-track')}>
          <span className={cx('absolute top-[3px] left-[3px] h-[14px] w-[14px] rounded-full bg-white shadow-seg transition-transform', on && 'translate-x-[14px]')} />
        </button>
      }
    >
      {waiting && !map && <p role="status" className="mt-[6px] text-right text-[10.5px] text-mute phone:text-[11.5px]">{t('Working it out')}</p>}
      {map && (
        <div className="mt-[6px]">
          <span className="block h-[8px] rounded-[4px]" style={{ background: `linear-gradient(90deg, ${(trying ? TAKEN : HOURS).join(', ')})` }} />
          <div className="tnum mt-[4px] flex justify-between text-[10.5px] text-mute phone:text-[11.5px]">
            <span>{hours(0)}</span>
            {!map.done && <span role="status">{t('Working it out')}</span>}
            <span>{trying ? t('{n} h and more', { n: MOST_TAKEN }) : hours(most)}</span>
          </div>
        </div>
      )}
    </Section>
  )
}
