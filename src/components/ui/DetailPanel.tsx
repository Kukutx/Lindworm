import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { DESK_RIGHT } from '../../app/layout'
import { useCardFocus } from '../../hooks/useCardFocus'
import { useDetail } from '../../hooks/useDetail'
import { markRunsOn } from '../../hooks/markRunsOn'
import { deskMeasured, useStore } from '../../store/useStore'
import { useReturnFocus } from './returnFocus'

/**
 * The room, in px, below which the card is laid out tighter (`data-short`, read by the cards' parts in details.tsx as
 * `group-data-[short]/card:`), so that more of its rows show between its head and its action row: on a window as
 * short as 1280 x 800, not on 1366 x 768, where every card shows whole as it is (the site card, the tallest, takes
 * 485 px).
 */
export const SHORT_CARD = 440
/**
 * The room below which the card's head scrolls with its rows (`data-low`), as on a phone on its side: pinned, it
 * would leave a row or two to read.
 */
export const LOW_CARD = 260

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
  // The room the window leaves the card, whatever it holds: its box runs from its top to above the panels under it.
  useLayoutEffect(() => {
    const box = panel.current
    if (!box) return
    const measure = () => {
      box.toggleAttribute('data-short', box.clientHeight < SHORT_CARD)
      box.toggleAttribute('data-low', box.clientHeight < LOW_CARD)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    return () => watch.disconnect()
  }, [])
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
          className="card thin-scroll pointer-events-auto relative max-h-full overflow-y-auto overscroll-contain px-[14px] pt-[13px] pb-[10px] [--foot-pad:10px]"
          style={{ width: DESK_RIGHT.card }}
        >
          <div ref={markRunsOn}>{body}</div>
          <div className="card-end" aria-hidden />
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
