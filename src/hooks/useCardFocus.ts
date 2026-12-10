import { useEffect, useRef } from 'react'
import { useStore } from '../store/useStore'

/**
 * Moves keyboard focus to the card `find` gives each time a search opens something,
 * so it does not fall back to the page. Only for a search made while the card is
 * shown: a card that appears later (the layout changing between phone and desktop)
 * leaves the focus where it is.
 */
export function useCardFocus(find: () => HTMLElement | null | undefined) {
  const times = useStore((s) => s.cardFocus)
  const seen = useRef(times)
  useEffect(() => {
    if (times === seen.current) return
    seen.current = times
    find()?.focus({ preventScroll: true })
  }, [times, find])
}
