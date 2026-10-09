import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { thumbnail, type ThumbKey } from '../../scene/thumbnails'
import type { Tone } from '../../sim/view'
import { cx } from './cx'

const TONES: Record<Tone, string> = {
  green: 'bg-[#dcf5e5] text-[#15803d]',
  blue: 'bg-[#e3ebff] text-[#2a53d6]',
  amber: 'bg-[#fdebd1] text-[#c2670c]',
  grey: 'bg-[#eff1f6] text-[#7a8296]',
  red: 'bg-[#fde4e4] text-[#c62828]',
}

export function Chip({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex h-[22px] items-center justify-center rounded-md px-2 text-[11px] font-medium leading-none whitespace-nowrap', TONES[tone], className)}>
      {children}
    </span>
  )
}

export function Bar({ value, tone = 'blue', className }: { value: number; tone?: 'blue' | 'green'; className?: string }) {
  return (
    <div className={cx('h-[4px] overflow-hidden rounded-full bg-[#e3e7f1]', className)}>
      <div
        className={cx('h-full rounded-full transition-[width] duration-700 ease-out', tone === 'blue' ? 'bg-brand' : 'bg-[#22a559]')}
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
      />
    </div>
  )
}

/** A render of the real 3D model on a soft tile. */
export function Thumb({ k, size = 40, pad = 3, className }: { k: ThumbKey; size?: number; pad?: number; className?: string }) {
  const src = useMemo(() => thumbnail(k), [k])
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-[11px] bg-brand-50', className)} style={{ width: size, height: size }}>
      <img src={src} alt="" draggable={false} style={{ width: size - pad * 2, height: size - pad * 2 }} />
    </span>
  )
}

export function IconButton({ active, title, onClick, children }: { active?: boolean; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cx(
        'grid h-[26px] w-[26px] place-items-center rounded-lg border transition-colors',
        active ? 'border-brand bg-brand text-white' : 'border-[#e2e6f0] bg-white text-ink-2 hover:bg-[#f2f4fa]',
      )}
    >
      {children}
    </button>
  )
}

/** Label / value line used throughout the detail cards. */
export function Row({ label, children, link }: { label: string; children: ReactNode; link?: boolean }) {
  return (
    <div className="flex h-[28.5px] items-center justify-between border-b border-line text-[11.5px] last:border-b-0">
      <span className="text-mute">{label}</span>
      <span className={cx('tnum font-semibold', link ? 'text-brand' : 'text-ink')}>{children}</span>
    </div>
  )
}
