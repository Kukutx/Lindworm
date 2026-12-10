import { AnimatePresence, motion } from 'framer-motion'
import { useRef } from 'react'
import { useCardFocus } from '../../hooks/useCardFocus'
import { useDetail } from '../../hooks/useDetail'

/** Right-hand card: the active site by default, or whatever is selected. */
export function DetailPanel() {
  const { key, body } = useDetail()
  const card = useRef<HTMLDivElement>(null)
  useCardFocus(card)
  return (
    // Above the operations panel on a short window (`--ops-room`, set by it), scrolling within.
    <div className="absolute top-[79px] right-[26px] bottom-(--ops-room,auto) z-10 flex flex-col">
      <AnimatePresence mode="popLayout" initial>
        <motion.div
          ref={card}
          key={key}
          tabIndex={-1}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.12 } }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="card thin-scroll pointer-events-auto max-h-full w-[337px] overflow-y-auto overscroll-contain px-[14px] pt-[13px] pb-[10px]"
        >
          {body}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
