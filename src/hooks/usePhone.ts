import { useSyncExternalStore } from 'react'
import { CONTROLS_QUERY, STRIP_QUERY, mediaQuery, phoneQuery } from '../app/layout'
import { useStore } from '../store/useStore'

// One subscribe function per query, so that React does not subscribe again on every render.
const subscribers = new Map<string, (changed: () => void) => () => void>()
function subscriber(text: string) {
  let subscribe = subscribers.get(text)
  if (!subscribe) {
    subscribe = (changed) => {
      const q = mediaQuery(text)
      q?.addEventListener('change', changed)
      return () => q?.removeEventListener('change', changed)
    }
    subscribers.set(text, subscribe)
  }
  return subscribe
}

/** A media query as React state, following rotation and resizing. */
function useQuery(text: string) {
  const snapshot = () => mediaQuery(text)?.matches ?? false
  return useSyncExternalStore(subscriber(text), snapshot, snapshot)
}

/** Whether the window gets the phone layout (see app/layout.ts). */
export const usePhone = () => useQuery(phoneQuery())

/**
 * In the phone layout with the sheet open, what sits above it makes way for the
 * map where there is no room for it: the KPI strip below `STRIP_BELOW` px of
 * height, the camera controls too below `CONTROLS_BELOW`.
 */
export function useMakeWay(what: 'strip' | 'controls') {
  const phone = usePhone()
  const short = useQuery(what === 'strip' ? STRIP_QUERY : CONTROLS_QUERY)
  const sheet = useStore((s) => s.sheet)
  return phone && short && sheet
}
