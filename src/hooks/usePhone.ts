import { useEffect, useInsertionEffect, useRef, useSyncExternalStore } from 'react'
import { CONTROLS_QUERY, SIDE_QUERY, STRIP_QUERY, mediaQuery, phoneQuery } from '../app/layout'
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

/** Whether the phone layout holds its sheet at the side (a phone on its side, a wide short window: app/layout.ts). */
export function useSideSheet() {
  const phone = usePhone()
  const side = useQuery(SIDE_QUERY)
  return phone && side
}

/**
 * Marks the layout chosen on the root element, for the `phone:` styles (index.css): before any panel's layout effect
 * runs, so that what a panel measures as it is drawn (the hall's banner, the desktop's camera controls) is measured with
 * the styles of the layout it is drawn in, not the one it leaves. A parent's layout effects run after its children's.
 */
export function useMarkLayout(phone: boolean) {
  useInsertionEffect(() => {
    document.documentElement.dataset.layout = phone ? 'phone' : 'desktop'
  }, [phone])
}

/** Frames the view again at once where the layout changes: the phone's or the desktop's, the sheet at the foot or the side. */
export function useReframeOnLayout(phone: boolean, side: boolean) {
  const was = useRef({ phone, side })
  useEffect(() => {
    if (was.current.phone === phone && was.current.side === side) return
    was.current = { phone, side }
    useStore.getState().reframe()
  }, [phone, side])
}

/**
 * In the phone layout with the sheet open, what sits above it makes way for the
 * map where there is no room for it: the KPI strip below `STRIP_BELOW` px of
 * height, the camera controls too below `CONTROLS_BELOW`. Beside a side sheet
 * nothing does.
 */
export function useMakeWay(what: 'strip' | 'controls') {
  const phone = usePhone()
  const side = useQuery(SIDE_QUERY)
  const short = useQuery(what === 'strip' ? STRIP_QUERY : CONTROLS_QUERY)
  const sheet = useStore((s) => s.sheet)
  return phone && !side && short && sheet
}
