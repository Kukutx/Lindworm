import { useState, type PointerEvent, type ReactNode } from 'react'
import { t } from '../../i18n'
import { fmtTime } from '../../i18n/format'

const [W, H] = [300, 44]
const DAY = 1440
/** Minutes between two points of the usual line. */
const STEP = 30

type Point = { at: number; value: number }

/**
 * A figure's label and value, and under them its day: what it usually is, hour by hour, what it has been, and where it
 * is likely to go from now. Pointing at the day reads it there.
 */
export function DayLine({ label, value, now, reading, readings, usual, ahead, write, children }: { label: string; value: ReactNode; /** Minutes since midnight. */ now: number; reading: number; readings: readonly Point[]; usual: (minutes: number) => number; ahead: readonly Point[]; write: (value: number) => string; children?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null)
  const day = Array.from({ length: DAY / STEP + 1 }, (_, i) => ({ at: i * STEP, value: usual(i * STEP) }))
  const been = [...readings.filter((r) => r.at >= 0 && r.at < now), { at: now, value: reading }]
  // What comes after midnight has no room in this day.
  const next = [{ at: now, value: reading }, ...ahead].filter((p) => p.at <= DAY)
  const all = [...day, ...been, ...next].map((p) => p.value)
  const max = Math.max(...all)
  const min = Math.min(0, ...all)
  const x = (at: number) => (at / DAY) * W
  const y = (n: number) => H - 3 - ((n - min) / (max - min || 1)) * (H - 6)
  const path = (line: readonly Point[]) => line.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setHover(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (DAY / 10)) * 10)
  }
  return (
    <div className="border-b border-line py-[6px] last:border-b-0">
      <div className="tnum flex items-baseline justify-between text-[11.5px] phone:text-[12.5px]">
        <span className="text-mute">{label}</span>
        <span className="font-semibold text-ink">{hover === null ? value : <span className="font-medium text-ink-2">{t('{time} · usually {value}', { time: fmtTime(hover), value: write(usual(hover)) })}</span>}</span>
      </div>
      <div className="relative mt-[4px]">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[44px] w-full touch-pan-y" aria-hidden onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHover(null)}>
          <rect width={W} height={H} fill="transparent" />
          <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="stroke-line-2" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          <path d={path(day)} fill="none" className="stroke-mute" strokeWidth="1.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {been.length > 1 && <path d={path(been)} fill="none" className="stroke-brand" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          {next.length > 1 && <path d={path(next)} fill="none" className="stroke-brand" strokeWidth="2" strokeDasharray="3 3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="pointer-events-none absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" style={{ left: `${(now / DAY) * 100}%`, top: `${(y(reading) / H) * 100}%` }} />
      </div>
      <div className="tnum relative mt-[2px] h-[12px] text-[10px] leading-[12px] text-mute" aria-hidden>
        {[0, 6, 12, 18, 24].map((hour) => (
          <span key={hour} className="absolute" style={hour === 24 ? { right: 0 } : { left: `${(hour / 24) * 100}%`, transform: hour ? 'translateX(-50%)' : undefined }}>
            {hour}
          </span>
        ))}
      </div>
      {children}
    </div>
  )
}
