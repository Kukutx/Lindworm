import { FlaskConical, RotateCcw, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type PointerEvent } from 'react'
import { domain, type Lever, type Outlook, type ProjectionResult } from '../../domain'
import { t } from '../../i18n'
import { fmtChange, fmtInt, fmtNum, fmtPct, fmtTime } from '../../i18n/format'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { IconButton } from './primitives'

/** A figure as the domain asks for it to be written. */
const written = (o: Pick<Outlook, 'format' | 'unit'>, n: number) => `${o.format === 'percent' ? fmtPct(n) : o.format === 'integer' ? fmtInt(n) : fmtNum(n, 1)}${o.unit ? ` ${o.unit}` : ''}`

/** Waits this long after a lever has moved: one being dragged is not a question yet. */
const SETTLE_MS = 220

/**
 * What if: the levers of the domain's own projection, and what follows from them, beside what follows from leaving
 * everything as it is. In the detail card's place; for the place in view, or all of them.
 */
export function WhatIfCard() {
  useLang()
  const overview = useStore((s) => s.overview)
  const active = useStore((s) => s.activeSite)
  const site = overview ? null : active
  // Another place has other levers: starts again.
  return <Card key={site ?? '*'} site={site} />
}

function Card({ site }: { site: string | null }) {
  const projector = domain().projector!
  const lang = useLang()
  // As the world was when the card opened: levers do not move under the reader's hand.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worded again in another language
  const levers = useMemo(() => projector.levers(site), [projector, site, lang])
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(levers.map((l) => [l.key, l.now])))
  const [minutes, setMinutes] = useState(projector.horizons[Math.min(1, projector.horizons.length - 1)])
  const [from] = useState(() => domain().runtime.clock())
  const [answer, setAnswer] = useState<{ result: ProjectionResult; asked: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const moved = levers.some((l) => values[l.key] !== l.now)
  const asked = JSON.stringify([minutes, values, lang])

  useEffect(() => {
    let current = true
    const changed = Object.fromEntries(levers.filter((l) => values[l.key] !== l.now).map((l) => [l.key, values[l.key]]))
    const wait = setTimeout(() => {
      projector.run({ site, minutes, levers: changed }).then(
        (result) => {
          if (!current) return
          setFailed(false)
          setAnswer({ result, asked })
        },
        (error) => {
          if (!current) return
          console.error('[lindworm] the projection failed', error)
          setFailed(true)
        },
      )
    }, SETTLE_MS)
    return () => {
      current = false
      clearTimeout(wait)
    }
  }, [projector, levers, site, minutes, values, asked])

  const place = site ? domain().place(site).name : t('Network overview')
  return (
    <>
      <div data-card-head className="flex items-start gap-[10px]">
        <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-brand-50 text-brand-ink">
          <FlaskConical size={19} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 pt-[1px] leading-none">
          <div className="text-[10.5px] font-medium text-mute">{t('What if')}</div>
          <div className="mt-[4px] truncate text-[15px] font-bold tracking-[-0.01em] text-ink">{place}</div>
          <div className="tnum mt-[5px] text-[11px] text-mute">{t('From {from} to {to}', { from: fmtTime(from), to: fmtTime(from + minutes) })}</div>
        </div>
        <div className="flex gap-[5px] phone:gap-[6px] touch:gap-[18px]">
          {moved && (
            <IconButton title={t('Everything as now')} onClick={() => setValues(Object.fromEntries(levers.map((l) => [l.key, l.now])))}>
              <RotateCcw size={13} strokeWidth={2.3} />
            </IconButton>
          )}
          <IconButton title={t('Close')} onClick={() => useStore.getState().setWhatIf(false)}>
            <X size={14} strokeWidth={2.3} />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-col gap-[3px] pt-[11px]">
        {levers.map((lever) => (
          <LeverRow key={lever.key} lever={lever} value={values[lever.key]} onChange={(value) => setValues((v) => ({ ...v, [lever.key]: value }))} />
        ))}
      </div>

      <div role="group" aria-label={t('How far ahead')} className="mt-[9px] flex h-[28px] rounded-[9px] bg-seg p-[2px] phone:h-[44px]">
        {projector.horizons.map((h) => (
          <button key={h} aria-pressed={h === minutes} onClick={() => setMinutes(h)} className={cx('tnum flex-1 rounded-[7px] text-[11px] font-semibold phone:text-[12.5px]', h === minutes ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}>
            {h % 60 ? t('{n} min', { n: h }) : t('{n} h', { n: h / 60 })}
          </button>
        ))}
      </div>

      {failed ? (
        <div className="py-[18px] text-center text-[11.5px] text-mute">{t('The projection could not be worked out')}</div>
      ) : (
        <Outlooks answer={answer?.result ?? null} busy={answer?.asked !== asked} moved={moved} from={from} />
      )}
      <p className="border-t border-line pt-[8px] pb-[2px] text-[10.5px] leading-[1.4] text-mute phone:text-[11.5px]">
        {projector.basis()}
        {answer && answer.result.runs > 1 && ` ${t('Runs averaged: {n}.', { n: answer.result.runs })}`}
      </p>
    </>
  )
}

export function LeverRow({ lever, value, onChange }: { lever: Lever; value: number; onChange: (value: number) => void }) {
  const id = useId()
  const text = (n: number) => lever.unit?.(n) ?? fmtNum(n, Number.isInteger(lever.step) ? 0 : 1)
  const share = lever.max > lever.min ? (value - lever.min) / (lever.max - lever.min) : 0
  const at = lever.max > lever.min ? (lever.now - lever.min) / (lever.max - lever.min) : 0
  return (
    <div>
      <div className="flex items-baseline justify-between text-[11.5px] phone:text-[12.5px]">
        <label htmlFor={id} className="text-ink-2">
          {lever.label()}
        </label>
        <span className={cx('tnum font-semibold', value === lever.now ? 'text-ink' : 'text-brand-ink')}>
          {value !== lever.now && <span className="font-medium text-mute">{text(lever.now)} → </span>}
          {text(value)}
        </span>
      </div>
      <div className="relative h-[20px] phone:h-[40px]">
        <span className="absolute inset-x-[8px] top-1/2 h-[4px] -translate-y-1/2 rounded-full bg-track">
          <span className="block h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} />
        </span>
        {/* Where it is now. */}
        <span className="absolute inset-x-[8px] top-0 h-full" aria-hidden>
          <span className="absolute top-1/2 h-[10px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-faint" style={{ left: `${at * 100}%` }} />
        </span>
        <input id={id} type="range" className="replay-line absolute inset-0 h-full w-full" min={lever.min} max={lever.max} step={lever.step} value={value} disabled={lever.max <= lever.min} aria-valuetext={text(value)} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
    </div>
  )
}

/** The figures, one under another, each on a scale of its own; pointing at one reads them all at the same moment. */
function Outlooks({ answer, busy, moved, from }: { answer: ProjectionResult | null; busy: boolean; moved: boolean; from: number }) {
  const [hover, setHover] = useState<number | null>(null)
  if (!answer)
    return (
      <div className="grid h-[180px] place-items-center text-[11.5px] text-mute" role="status">
        <span className="flex items-center gap-[8px]">
          <span className="spinner" aria-hidden /> {t('Working it out')}
        </span>
      </div>
    )
  const last = answer.minutes.length - 1
  const at = Math.min(hover ?? last, last)
  return (
    <div className={cx('pt-[10px] transition-opacity duration-200', busy && 'opacity-55')} aria-busy={busy}>
      <div className="flex h-[16px] items-center gap-[12px] text-[10.5px] text-ink-2 phone:text-[11.5px]">
        <span className="flex items-center gap-[5px]">
          <svg width="16" height="4" aria-hidden>
            <line x1="0" x2="16" y1="2" y2="2" className="stroke-mute" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          {t('As now')}
        </span>
        {moved && (
          <span className="flex items-center gap-[5px]">
            <svg width="16" height="4" aria-hidden>
              <line x1="0" x2="16" y1="2" y2="2" className="stroke-brand" strokeWidth="2" />
            </svg>
            {t('With the changes')}
          </span>
        )}
        <span className="tnum ml-auto text-mute">{fmtTime(from + answer.minutes[at])}</span>
      </div>
      {answer.series.map((o) => (
        <Figure key={o.key} outlook={o} minutes={answer.minutes} at={at} pointed={hover !== null} moved={moved} onPoint={setHover} />
      ))}
    </div>
  )
}

const [W, H] = [300, 34]

function Figure({ outlook: o, minutes, at, pointed, moved, onPoint }: { outlook: Outlook; minutes: number[]; at: number; pointed: boolean; moved: boolean; onPoint: (index: number | null) => void }) {
  const all = moved ? [...o.baseline, ...o.scenario] : o.baseline
  let [low, high] = [Math.min(...all), Math.max(...all)]
  // A figure that hardly moves is drawn hardly moving: never less than a few percent of itself from foot to head.
  const least = Math.max(Math.abs(high) * 0.04, 1)
  if (high - low < least) [low, high] = [(low + high - least) / 2, (low + high + least) / 2]
  const end = minutes[minutes.length - 1]
  const x = (i: number) => (minutes[i] / end) * W
  const y = (n: number) => H - 3 - ((n - low) / (high - low)) * (H - 6)
  const path = (line: number[]) => line.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('')
  const by = o.scenario[at] - o.baseline[at]
  const shown = o.format === 'decimal' ? Math.round(by * 10) / 10 : Math.round(by)
  const good = !o.better || !shown ? null : o.better === 'more' ? shown > 0 : shown < 0
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const minute = ((e.clientX - box.left) / box.width) * end
    let nearest = 0
    for (let i = 1; i < minutes.length; i++) if (Math.abs(minutes[i] - minute) < Math.abs(minutes[nearest] - minute)) nearest = i
    onPoint(nearest)
  }
  const reading = moved ? `${written(o, o.baseline[at])} → ${written(o, o.scenario[at])}` : written(o, o.baseline[at])
  return (
    <div className="border-b border-line py-[6px] last:border-b-0">
      <div className="tnum flex items-baseline justify-between text-[11.5px] phone:text-[12.5px]">
        <span className="text-mute">{o.label}</span>
        <span className="font-semibold text-ink">
          {moved && <span className="font-medium text-mute">{written(o, o.baseline[at])} → </span>}
          {written(o, moved ? o.scenario[at] : o.baseline[at])}
          {moved && <span className={cx('ml-[6px] text-[10.5px] font-semibold', good === null ? 'text-mute' : good ? 'text-ok-ink' : 'text-bad-ink')}>{shown ? fmtChange(shown, o.format === 'decimal' ? 1 : 0) : t('no change')}</span>}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-[3px] block h-[34px] w-full touch-pan-y" role="img" aria-label={`${o.label}: ${reading}`} onPointerMove={point} onPointerDown={point} onPointerLeave={() => onPoint(null)}>
        <rect width={W} height={H} fill="transparent" />
        {pointed && <line x1={x(at)} x2={x(at)} y1="0" y2={H} className="stroke-line-2" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        <path d={path(o.baseline)} fill="none" className="stroke-mute" strokeWidth="1.6" strokeDasharray="4 3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {moved && <path d={path(o.scenario)} fill="none" className="stroke-brand" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  )
}
