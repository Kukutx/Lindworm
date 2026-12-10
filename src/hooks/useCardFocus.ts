import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useStore } from '../store/useStore'

/**
 * Moves keyboard focus to `card` each time a search opens something, so it does
 * not fall back to the page. Only for a search made while the card is shown: a
 * card that appears later (the layout changing between phone and desktop) leaves
 * the focus where it is.
 */
export function useCardFocus(card: RefObject<HTMLElement | null>) {
  const times = useStore((s) => s.cardFocus)
  const seen = useRef(times)
  useEffect(() => {
    if (times === seen.current) return
    seen.current = times
    card.current?.focus({ preventScroll: true })
  }, [times, card])
}

/**
 * A ref to the newest of the cards that take turns with an exit animation: the
 * card leaving lets go of it only if no newer card has taken its place.
 */
export function useNewest<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const attach = useCallback((el: T | null) => {
    if (!el) return
    ref.current = el
    return () => {
      if (ref.current === el) ref.current = null
    }
  }, [])
  return [ref, attach] as const
}
