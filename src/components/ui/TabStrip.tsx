import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { reducedMotion } from '../../app/motion'
import { useStripEnds, wheelAlong } from '../../hooks/useStripEnds'
import { cx } from './cx'
import { tabKeys } from './roving'

/**
 * A panel's tabs in one row, whatever their number: past its place the row scrolls sideways by the wheel, a finger or the arrow
 * at an end that has more, and the tab that shows is always in view. `shown` is that tab's key, `words` what the tabs say.
 */
export function TabStrip({ shown, words, children }: { shown: string; words: string; children: ReactNode }) {
  const { strip, ends, measure, maskImage } = useStripEnds<HTMLDivElement>(shown, words, true)
  // The page's own listener: React's cannot keep the wheel from what is behind.
  useEffect(() => {
    const el = strip.current
    if (!el) return
    const turn = (e: WheelEvent) => {
      const by = wheelAlong(e, el)
      if (!by) return
      e.preventDefault()
      el.scrollLeft += by
    }
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  }, [strip])
  const go = (way: 1 | -1) => strip.current?.scrollBy({ left: way * strip.current.clientWidth * 0.7, behavior: reducedMotion() ? 'auto' : 'smooth' })

  return (
    <div className="relative flex min-w-0 rounded-[9px] bg-seg">
      <div ref={strip} role="tablist" onKeyDown={tabKeys} onScroll={measure} className="no-scrollbar inset-focus flex min-w-0 overflow-x-auto p-[2px]" style={{ maskImage }}>
        {children}
      </div>
      {/* For a mouse. The keyboard has the arrow keys, a finger swipes. */}
      {ends.left && <End side="left" onClick={() => go(-1)} />}
      {ends.right && <End side="right" onClick={() => go(1)} />}
    </div>
  )
}

function End({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight
  return (
    <button aria-hidden tabIndex={-1} data-strip-end={side} onClick={onClick} className={cx('absolute inset-y-0 my-auto grid h-[24px] w-[24px] place-items-center rounded-[7px] text-ink-2 hover:text-ink touch:hidden', side === 'left' ? 'left-[1px]' : 'right-[1px]')}>
      <Icon size={14} strokeWidth={2.4} />
    </button>
  )
}
