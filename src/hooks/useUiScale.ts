import { useSyncExternalStore } from 'react'
import { followPointer, uiScale } from '../app/layout'

/**
 * The UI is designed at 1440 px wide and grows with a wider window. It never
 * shrinks: narrower windows let the panels restack instead (see the container
 * queries on each panel). The phone layout is not scaled at all.
 */
const measure = () => uiScale(window.innerWidth, undefined, window.innerHeight)

/**
 * Calls `changed` when the scale may have changed: the window's size, and the pointer, whose controls need
 * more height with a finger (a 2-in-1 turned into a tablet).
 */
export function followScale(changed: () => void) {
  window.addEventListener('resize', changed)
  const stop = followPointer(changed)
  return () => {
    window.removeEventListener('resize', changed)
    stop()
  }
}

export const useUiScale = () => useSyncExternalStore(followScale, measure, measure)
