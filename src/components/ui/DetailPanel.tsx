import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useRef } from 'react'
import { useCardFocus } from '../../hooks/useCardFocus'
import { useDetail } from '../../hooks/useDetail'
import { markRunsOn } from '../../hooks/markRunsOn'
import { useReturnFocus } from './returnFocus'

/** Right-hand card: the active site by default, or whatever is selected. */
export function DetailPanel() {
  const { key, body } = useDetail()
  const panel = useRef<HTMLDivElement>(null)
  // The card shown now, found when a search needs it: one that comes back during its exit animation is the same element.
  useCardFocus(() => panel.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`))
  useReturnFocus(useCallback(() => panel.current, []))
  return (
    // Above the operations panel and the tracker where they reach under it (`--ops-room`, `--tracker-room`,
    // set by them), or the foot of the window; scrolling within.
    <div ref={panel} className="absolute top-[79px] right-[26px] bottom-[max(var(--ops-room,16px),var(--tracker-room,16px))] z-10 flex flex-col">
      <AnimatePresence mode="popLayout" initial>
        <motion.div
          key={key}
          data-card={key}
          tabIndex={-1}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.12 } }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="card thin-scroll pointer-events-auto relative max-h-full w-[337px] overflow-y-auto overscroll-contain px-[14px] pt-[13px] pb-[10px] [--foot-pad:10px]"
        >
          <div ref={markRunsOn}>{body}</div>
          <div className="card-end" aria-hidden />
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
