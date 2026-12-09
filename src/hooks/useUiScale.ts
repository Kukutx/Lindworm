import { useEffect, useState } from 'react'
import { uiScale } from '../app/layout'

/**
 * The UI is designed at 1440 px wide and scales with the window. It never
 * shrinks below a legible size: narrower windows keep that floor and let the
 * panels restack instead (see the container queries on each panel). A phone
 * has a layout of its own and is not scaled at all.
 */
const measure = () => uiScale(window.innerWidth)

export function useUiScale() {
  const [scale, setScale] = useState(measure)
  useEffect(() => {
    const on = () => setScale(measure())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return scale
}
