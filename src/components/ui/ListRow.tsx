import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ref, Status } from '../../domain'
import { useStore } from '../../store/useStore'
import { dotStyle } from './contrast'
import { cx } from './cx'
import { Bar, Chip } from './primitives'
import { pickKey } from './returnFocus'

/** What every row is: a button that picks its thing, marked while that is picked or pointed at in the scene. */
function Row({ to, children }: { to: Ref; children: ReactNode }) {
  const select = useStore((s) => s.select)
  const setHover = useStore((s) => s.setHover)
  const selection = useStore((s) => s.selection)
  const on = selection?.kind === to.kind && selection.id === to.id
  // The row of what the pointer is over in the scene, as the scene marks what it is over here.
  const over = useStore((s) => s.hover?.kind === to.kind && s.hover.id === to.id)
  return (
    <button
      data-pick={pickKey(to)}
      className={cx('flex h-[32px] w-full shrink-0 items-center gap-[8px] border-b border-line pr-[2px] pl-[6px] text-left transition-colors last:border-b-0 phone:h-[50px] phone:pl-[4px] touch:h-[44px]', on ? 'bg-brand-50' : over ? 'bg-hover' : 'hover:bg-hover')}
      onClick={() => select(to)}
      onPointerEnter={() => setHover(to)}
      onPointerLeave={() => setHover(null)}
    >
      {children}
      {/* A phone's rows are plainly tappable; the room goes to the text. */}
      <ChevronRight size={14} strokeWidth={2.3} className="shrink-0 text-ink phone:hidden" />
    </button>
  )
}

/** A row for a thing with a name of its own, of any length: it takes the row's room, and what is told of it stands under it. */
export function NamedLine({ to, name, text, status, tail }: { to: Ref; name: string; text: string; status: Status | null; tail: ReactNode }) {
  return (
    <Row to={to}>
      <span className="min-w-0 flex-1 leading-none">
        <span className="block truncate text-[11.5px] font-semibold text-ink phone:text-[12.5px]">{name}</span>
        {text && <span className="tnum mt-[3px] block truncate text-[9.5px] text-mute phone:mt-[4px] phone:text-[10.5px]">{text}</span>}
      </span>
      {status && (
        <Chip tone={status.tone} className="min-w-[70px] shrink-0 !px-[7px]">
          {status.label}
        </Chip>
      )}
      {tail}
    </Row>
  )
}

/**
 * One row. `stack` (beside a side sheet, about 300 px wide) stands the figure under the chip, so the row's text
 * keeps the room for a truck's id, its carrier's dot and where it is. `count`: the figure may be a load of pallets
 * ("18/18 pallets"), which takes a wider column than a battery's charge, out of the text's room.
 */
export function Line({ to, head, sub, children, status, tail, stack = false, count = false }: { to: Ref; head: string; sub?: string; children: ReactNode; status: Status; tail: ReactNode; stack?: boolean; count?: boolean }) {
  return (
    <Row to={to}>
      <span className="w-[70px] shrink-0 leading-none phone:w-[66px]">
        <span className="tnum block truncate text-[11.5px] font-bold text-ink phone:text-[12.5px]">{head}</span>
        {sub && <span className="mt-[2px] block truncate text-[9.5px] text-mute phone:mt-[4px] phone:text-[10.5px]">{sub}</span>}
      </span>
      <span className="tnum flex min-w-0 flex-1 items-center gap-[7px] truncate text-[11.5px] text-ink-2 phone:text-[12px]">{children}</span>
      {stack ? (
        <span className="flex min-w-[70px] shrink-0 flex-col items-center gap-[4px]">
          <Chip tone={status.tone} className="w-full !px-[5px]">
            {status.label}
          </Chip>
          {tail != null && <span className="tnum text-[11px] leading-none text-ink-2">{tail}</span>}
        </span>
      ) : (
        <>
          <Chip tone={status.tone} className="min-w-[70px] shrink-0 !px-[5px]">
            {status.label}
          </Chip>
          {/* A load wide enough for two digits each side ("18/18 pallets"), with a truck's id and its carrier's name kept
              whole; a charge ("100%") leaves a forklift's task its room, in Chinese whole. */}
          <span className={cx('tnum shrink-0 text-[10.5px] text-ink-2 phone:w-[50px] phone:pl-[6px] phone:text-[11px]', count ? 'w-[72px] pl-[5px]' : 'w-[64px] pl-[8px]')}>{tail}</span>
        </>
      )}
    </Row>
  )
}

// The narrowest phones keep the room for the truck's id; a stacked row (`keep`) has room for both.
export const Dot = ({ color, keep = false }: { color: string; keep?: boolean }) => <span className={cx('carrier-dot h-[6px] w-[6px] shrink-0 rounded-full', !keep && '@max-[360px]:hidden')} style={dotStyle(color)} />

/** A bar with its figure under it, on one line ("2/6 pallets"); `short`, where given, stands in for the figure on a
 * phone, whose cell is too narrow for the unit, and screen readers still hear the whole figure. */
export function Progress({ value, text, short, stack = false }: { value: number; text: string; short?: string; stack?: boolean }) {
  // Under a chip: a shorter bar with the figure beside it, on one line.
  if (stack)
    return (
      <span className="flex items-center gap-[5px]">
        <Bar value={value} tone="green" className="w-[28px]" />
        <span aria-hidden="true">{short ?? text}</span>
        <span className="sr-only">{text}</span>
      </span>
    )
  return (
    <span className="block">
      <Bar value={value} tone="green" className="w-[46px]" />
      {short === undefined ? (
        <span className="mt-[3px] block leading-[1.1] whitespace-nowrap">{text}</span>
      ) : (
        <span className="mt-[3px] block leading-[1.1] whitespace-nowrap">
          <span className="phone:hidden">{text}</span>
          <span className="hidden phone:inline">
            <span aria-hidden="true">{short}</span>
            <span className="sr-only">{text}</span>
          </span>
        </span>
      )}
    </span>
  )
}
