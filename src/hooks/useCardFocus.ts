import { useEffect, type RefObject } from 'react'
import { useStore } from '../store/useStore'

/** Moves keyboard focus to `card` each time a search opens something, so it does not fall back to the page. */
export function useCardFocus(card: RefObject<HTMLElement | null>) {
  const times = useStore((s) => s.cardFocus)
  useEffect(() => {
    if (times) card.current?.focus({ preventScroll: true })
  }, [times, card])
}
