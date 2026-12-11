import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { DESK_RIGHT } from '../../app/layout'
import { useCardFocus } from '../../hooks/useCardFocus'
import { useDetail } from '../../hooks/useDetail'
import { markRunsOn } from '../../hooks/markRunsOn'
import { deskMeasured, useStore } from '../../store/useStore'
import { watchCard } from './cardFit'
import { useReturnFocus } from './returnFocus'

/** Right-hand card: the active site by default, or whatever is selected. */
export function DetailPanel() {
  const { key, body } = useDetail()
  const panel = useRef<HTMLDivElement>(null)
  // The card shown now, found when a search needs it: one that comes back during its exit animation is the same element.
  useCardFocus(() => panel.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`))
  useReturnFocus(useCallback(() => panel.current, []))
  // A hall is framed clear of the card as drawn: measured as it is drawn, with a hall stepped into at once, and again
  // as it changes.
  const inside = useStore((s) => s.inside)
  useLayoutEffect(() => {
    const card = panel.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)
    if (!card) return
    const measure = (fresh = false) => deskMeasured('card', card.offsetWidth, card.offsetHeight, fresh)
    measure(true)
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => measure())
    watch.observe(card)
    return () => watch.disconnect()
  }, [key, inside])
  // Tighter where the card shown would not fit the room its box leaves it (cardFit): decided anew as it is drawn, and
  // again as the room (the box, from its top to above the panels under it) or the card's rows change.
  useLayoutEffect(() => {
    const box = panel.current
    const card = box?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)
    if (box && card) return watchCard(box, card)
  }, [key])
  return (
    // Above the operations panel and the tracker where they reach under it (`--ops-room`, `--tracker-room`,
    // set by them), or the foot of the window; scrolling within.
    <div ref={panel} className="group/card absolute bottom-[max(var(--ops-room,16px),var(--tracker-room,16px))] z-10 flex flex-col" style={{ top: DESK_RIGHT.top, right: DESK_RIGHT.edge }}>
      <AnimatePresence mode="popLayout" initial>
        <motion.div
          key={key}
          data-card={key}
          tabIndex={-1}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.12 } }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          // Where its head tucks (low room, details.tsx), the browser keeps no row in place as the page changes (scroll
          // anchoring): Chrome moved the scroll by what the head gave up, twice, as it tucked.
          className="card thin-scroll pointer-events-auto relative max-h-full overflow-y-auto overscroll-contain px-[14px] pt-[13px] pb-[10px] [--foot-pad:10px] group-data-[low]/card:[overflow-anchor:none]"
          style={{ width: DESK_RIGHT.card }}
        >
          <div ref={markRunsOn}>{body}</div>
          <div className="card-end" aria-hidden />
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
