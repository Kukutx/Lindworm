import { Navigation, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useCanAct } from '../../app/command'
import type { CommandAnswer, Ref, Status } from '../../domain'
import { t } from '../../i18n'
import { useStore } from '../../store/useStore'
import { mounted, perform } from './action'
import { EYEBROW, HEAD, SUB, TITLE, TUCKED_OFF } from './cardHead'
import { cx } from './cx'
import { FocusGlyph } from './icons'
import { Bar, Chip, IconButton, Thumb } from './primitives'

/** What every detail card is made of: its head, its status line, tiles, and what an operator can do. */

/**
 * A "Maya Reyes · KTR-4410" line that wraps between its parts, never inside one (a plate at its hyphen), each
 * part keeping the dot after it. A line of one part wraps as words do.
 */
function Parts({ text }: { text: string }) {
  const parts = text.split(' · ')
  if (parts.length === 1) return text
  return parts.map((part, i) => (
    <Fragment key={i}>
      <span className="inline-block max-w-full truncate align-bottom">{i < parts.length - 1 ? `${part} ·` : part}</span>
      {i < parts.length - 1 && ' '}
    </Fragment>
  ))
}

export function Header({ thumb, eyebrow, title, sub, follow, closable = true }: { thumb: string; eyebrow: string; title: string; sub: string; follow?: boolean; closable?: boolean }) {
  const following = useStore((s) => s.follow)
  const toggleFollow = useStore((s) => s.toggleFollow)
  const focus = useStore((s) => s.focusSelection)
  const select = useStore((s) => s.select)
  return (
    <div data-card-head className={HEAD}>
      {/* Narrow phones (360 and 375 px are common) give its room to the words beside the buttons: a driver and plate. */}
      <Thumb k={thumb} size={42} className={`@max-[380px]:hidden ${TUCKED_OFF}`} />
      <div className="min-w-0 flex-1 pt-[1px] leading-none">
        <div className={EYEBROW}>{eyebrow}</div>
        <div className={TITLE}>{title}</div>
        <div className={SUB}>
          <Parts text={sub} />
        </div>
      </div>
      {/* On a touch screen given the desktop layout, the buttons' 44 px tap boxes side by side, not overlapping. */}
      <div className="flex gap-[5px] phone:gap-[6px] touch:gap-[18px]">
        <IconButton title={t('Centre on this')} onClick={focus}>
          <FocusGlyph size={14} />
        </IconButton>
        {follow && (
          <IconButton title={following ? t('Stop following') : t('Follow')} active={following} onClick={toggleFollow}>
            {/* The location arrow of a map app's "follow" mode, filled while it follows. */}
            <Navigation size={13} strokeWidth={2.2} fill={following ? 'currentColor' : 'none'} />
          </IconButton>
        )}
        {closable && (
          <IconButton title={t('Close')} onClick={() => select(null)}>
            <X size={14} strokeWidth={2.3} />
          </IconButton>
        )}
      </div>
    </div>
  )
}

export function StatusLine({ status, children }: { status: Status; children: string }) {
  return (
    <div className="flex items-center gap-[9px] pt-[11px] pb-[9px] [@media(max-height:499.98px)]:pt-[8px] [@media(max-height:499.98px)]:pb-[6px] group-data-[short]/card:pt-[8px] group-data-[short]/card:pb-[6px]">
      <Chip tone={status.tone} className="h-[24px] shrink-0 px-[9px] text-[11.5px]">
        {status.label}
      </Chip>
      <span className="tnum line-clamp-2 min-w-0 text-[11px] leading-[1.3] text-mute">
        <Parts text={children} />
      </span>
    </div>
  )
}

export function Meter({ value, tone, children }: { value: number; tone: 'blue' | 'green'; children: ReactNode }) {
  return (
    <div className="flex items-center gap-[10px] pb-[5px]">
      <Bar value={value} tone={tone} className="h-[5px] flex-1" />
      <span className="tnum text-[10.5px] text-mute">{children}</span>
    </div>
  )
}

/** Row of operator actions at the foot of a card; it stays in view while the card scrolls (`card-foot`). */
export function Actions({ children, hint }: { children: ReactNode; hint?: string }) {
  // A read-only view, or one that shows the past, offers no actions at all, rather than buttons that refuse.
  if (!useCanAct()) return null
  return (
    <div className="card-foot flex items-center gap-[9px] pt-[9px] [@media(max-height:499.98px)]:pt-[6px] group-data-[short]/card:pt-[6px]">
      {children}
      {hint && <span className="line-clamp-2 min-w-0 flex-1 text-[10.5px] leading-[1.3] text-mute phone:text-[11.5px]">{hint}</span>}
    </div>
  )
}

/**
 * A button that asks the world's owner to do something. It stays busy until
 * the owner has answered, and says so if the answer is no.
 */
export function Action({ children, onClick, primary }: { children: ReactNode; onClick: () => Promise<CommandAnswer>; primary?: boolean }) {
  const bump = useStore((s) => s.bump)
  const toast = useStore((s) => s.toast)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => mounted(alive), [])
  return (
    <button
      disabled={busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true)
        void perform(onClick, toast).finally(() => {
          bump()
          if (alive.current) setBusy(false)
        })
      }}
      className={cx(
        'flex h-[27px] shrink-0 items-center gap-[6px] rounded-[8px] px-[11px] text-[11.5px] font-semibold transition-colors disabled:cursor-default disabled:opacity-60 phone:h-[44px] phone:rounded-[11px] phone:px-[14px] phone:text-[12.5px] touch:hit-area',
        primary ? 'bg-brand text-white hover:bg-brand-600' : 'border border-line-2 bg-card text-ink hover:bg-tile',
      )}
    >
      {busy && <span className="spinner" aria-hidden />}
      {children}
    </button>
  )
}

/** A value that jumps to another entity when clicked. */
export function Link({ to, children }: { to: Ref; children: ReactNode }) {
  const select = useStore((s) => s.select)
  return (
    // On a phone, padded for a finger without moving the text around it; on a touch screen given the desktop layout,
    // tapped in a 44 px box over the rows beside it, which hold no buttons.
    <button className="font-semibold text-brand-ink hover:underline phone:-mx-[6px] phone:px-[6px] phone:py-[10px] touch:hit-area" onClick={() => select(to)}>
      {children}
    </button>
  )
}

/** A figure on a tile, two to a row. */
export function Tile({ label, children, bar, tone }: { label: string; children: ReactNode; bar?: number; tone?: 'blue' | 'green' }) {
  return (
    // A figure whose unit does not fit beside it takes the unit to the next line whole; the bars of a row of tiles
    // stay level at the foot.
    // On a short desktop card, tighter.
    <div className="flex flex-col rounded-[11px] bg-tile px-[9px] pt-[8px] pb-[8px] group-data-[short]/card:pt-[5px] group-data-[short]/card:pb-[6px]">
      <div className="text-[10px] text-mute phone:text-[11px] group-data-[short]/card:leading-[13px]">{label}</div>
      <div className="tnum mt-[3px] flex flex-wrap items-baseline gap-x-[4px] gap-y-[3px] text-[14px] leading-none font-bold text-ink group-data-[short]/card:mt-[1px]">{children}</div>
      {bar !== undefined && <div className="mt-auto pt-[7px] group-data-[short]/card:pt-[5px]"><Bar value={bar} tone={tone} /></div>}
    </div>
  )
}
