import { useSyncExternalStore } from 'react'
import { PHONE_QUERY, SHORT_QUERY, mediaQuery } from '../app/layout'
import { useStore } from '../store/useStore'

/** A media query as React state, following rotation and resizing. */
function useQuery(text: string) {
  const subscribe = (changed: () => void) => {
    const q = mediaQuery(text)
    q?.addEventListener('change', changed)
    return () => q?.removeEventListener('change', changed)
  }
  const snapshot = () => mediaQuery(text)?.matches ?? false
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Whether the window gets the phone layout (see app/layout.ts). */
export const usePhone = () => useQuery(PHONE_QUERY)

/** Whether the screen is too short to keep the KPI strip and the camera controls beside an open sheet. */
export const useShort = () => useQuery(SHORT_QUERY)

/** On a short screen with the sheet open, what sits above it makes way for the map. */
export function useMakeWay() {
  const phone = usePhone()
  const short = useShort()
  const sheet = useStore((s) => s.sheet)
  return phone && short && sheet
}
