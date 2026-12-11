import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { thumbnail, type ThumbKey } from '../../scene/thumbnails'
import type { Tone } from '../../sim/view'
import { cx } from './cx'

const TONES: Record<Tone, string> = {
  green: 'bg-ok-bg text-ok-ink',
  blue: 'bg-brand-100 text-brand-ink',
  amber: 'bg-warn-bg text-warn-ink',
  grey: 'bg-seg text-mute',
  red: 'bg-bad-bg text-bad-ink',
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
    <div className={cx('h-[4px] overflow-hidden rounded-full bg-track', className)}>
      <div
        className={cx('h-full rounded-full transition-[width] duration-700 ease-out', tone === 'blue' ? 'bg-brand' : 'bg-ok')}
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
      {src && <img src={src} alt="" draggable={false} style={{ width: size - pad * 2, height: size - pad * 2 }} />}
    </span>
  )
}

export function IconButton({ active, title, onClick, children }: { active?: boolean; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      // On a phone: a finger's size, filled rather than outlined so three in a row stay light. On a touch screen given
      // the desktop layout, drawn as with a mouse, so a card's head keeps its room, and tapped in a 44 px box (`hit-area`).
      className={cx(
        'grid h-[26px] w-[26px] place-items-center rounded-lg border transition-colors phone:h-[44px] phone:w-[44px] phone:rounded-full touch:hit-area',
        active ? 'border-brand bg-brand text-white' : 'border-line-2 bg-card text-ink-2 hover:bg-hover phone:border-transparent phone:bg-tile',
      )}
    >
      {children}
    </button>
  )
}

/** Label / value line used throughout the detail cards. */
export function Row({ label, children, link }: { label: string; children: ReactNode; link?: boolean }) {
  return (
    <div className="flex h-[28.5px] items-center justify-between border-b border-line text-[11.5px] last:border-b-0 phone:h-[40px] phone:gap-[12px] phone:text-[12.5px]">
      <span className="text-mute">{label}</span>
      <span className={cx('tnum font-semibold', link ? 'text-brand-ink' : 'text-ink')}>{children}</span>
    </div>
  )
}

/**
 * A choice of a few options for a touch screen: each option is 44 px tall to
 * tap, its pill drawn a little inside that.
 */
export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode; title?: string; lang?: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex h-[44px] rounded-[12px] bg-seg">
      {options.map((o) => {
        const on = o.value === value
        return (
          // `lang`: an option written in another language than the page's (a language's own name).
          <button key={o.value} title={o.title} aria-label={o.title} aria-pressed={on} lang={o.lang} onClick={() => onChange(o.value)} className="flex h-full min-w-[44px] flex-1 p-[3px]">
            <span
              className={cx(
                'tnum flex h-full w-full items-center justify-center gap-[6px] rounded-[9px] px-[8px] text-[12.5px] font-semibold whitespace-nowrap transition-colors',
                on ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2',
              )}
            >
              {o.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** A labelled line of a menu: the label on the left, wrapping rather than cut short, its control on the right. */
export function MenuLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-[12px] px-[10px] py-[5px]">
      <span className="min-w-0 text-[12.5px] leading-[1.25] text-ink-2">{label}</span>
      {/* Never narrower than its options: the label wraps instead. */}
      <div className="w-[min(184px,62%)] min-w-fit shrink-0">{children}</div>
    </div>
  )
}
