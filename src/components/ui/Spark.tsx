import { useState, type PointerEvent, type ReactNode } from 'react'
import { fmtTime } from '../../i18n/format'

const [W, H] = [300, 30]

/**
 * A figure's label and value, and under them the line of its recent past. Pointing at the line reads it there. `low`
 * and `high` fix the scale where the figure has one of its own; else it is the readings', though one that hardly
 * moves is drawn hardly moving.
 */
export function Spark({ label, value, readings, write, low, high, children }: { label: string; value: ReactNode; readings: readonly { at: number; value: number }[]; write: (value: number) => string; low?: number; high?: number; children?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null)
  const last = readings.length - 1
  const at = hover === null || hover > last ? null : hover
  let [min, max] = [low ?? Math.min(...readings.map((r) => r.value)), high ?? Math.max(...readings.map((r) => r.value))]
  const least = Math.max(Math.abs(max) * 0.04, 1e-3)
  if (max - min < least) [min, max] = [(min + max - least) / 2, (min + max + least) / 2]
  const from = readings[0]?.at ?? 0
  const span = (readings[last]?.at ?? 0) - from || 1
  const x = (i: number) => ((readings[i].at - from) / span) * W
  const y = (n: number) => H - 2 - ((Math.min(max, Math.max(min, n)) - min) / (max - min)) * (H - 4)
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const moment = from + ((e.clientX - box.left) / box.width) * span
    let nearest = 0
    for (let i = 1; i <= last; i++) if (Math.abs(readings[i].at - moment) < Math.abs(readings[nearest].at - moment)) nearest = i
    setHover(nearest)
  }
  return (
    <div className="border-b border-line py-[6px] last:border-b-0">
      <div className="tnum flex items-baseline justify-between text-[11.5px] phone:text-[12.5px]">
        <span className="text-mute">{label}</span>
        <span className="font-semibold text-ink">
          {at === null ? (
            value
          ) : (
            <>
              <span className="font-medium text-mute">{fmtTime(readings[at].at)} · </span>
              {write(readings[at].value)}
            </>
          )}
        </span>
      </div>
      {last > 1 && (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-[3px] block h-[30px] w-full touch-pan-y" aria-hidden onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHover(null)}>
          <rect width={W} height={H} fill="transparent" />
          <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={H} className="stroke-line-2" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          <path d={readings.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.value).toFixed(1)}`).join('')} fill="none" className="stroke-brand" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {children}
    </div>
  )
}
