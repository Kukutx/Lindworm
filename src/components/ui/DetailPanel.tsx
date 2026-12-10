import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useState } from 'react'
import { useCardFocus, useNewest } from '../../hooks/useCardFocus'
import { useDetail } from '../../hooks/useDetail'

/** Whether a scrolling element has more below what it shows. */
const runsOn = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight > 2

/** Right-hand card: the active site by default, or whatever is selected. */
export function DetailPanel() {
  const { key, body } = useDetail()
  const [card, attach] = useNewest<HTMLDivElement>()
  useCardFocus(card)
  // Whether the card runs on below its foot: its action row then shows a fade over the rows it covers.
  // Measured as it scrolls, and when its rows or its room change (a resize observer also reports at once).
  const [more, setMore] = useState(false)
  const watch = useCallback((rows: HTMLDivElement | null) => {
    const scroller = rows?.parentElement
    if (!rows || !scroller) return
    const watcher = new ResizeObserver(() => setMore(runsOn(scroller)))
    watcher.observe(rows)
    watcher.observe(scroller)
    return () => watcher.disconnect()
  }, [])
  return (
    // Above the operations panel (`--ops-room`, set by it), or the foot of the window without one; scrolling within.
    <div className="absolute top-[79px] right-[26px] bottom-(--ops-room,16px) z-10 flex flex-col">
      <AnimatePresence mode="popLayout" initial>
        <motion.div
          ref={attach}
          key={key}
          tabIndex={-1}
          data-more={more || undefined}
          onScroll={(e) => setMore(runsOn(e.currentTarget))}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.12 } }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="card thin-scroll pointer-events-auto max-h-full w-[337px] overflow-y-auto overscroll-contain px-[14px] pt-[13px] pb-[10px] [--foot-pad:10px]"
        >
          <div ref={watch}>{body}</div>
          <div className="card-end" aria-hidden />
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
