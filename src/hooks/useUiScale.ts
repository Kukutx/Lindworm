import { useEffect, useState } from 'react'
import { uiScale } from '../app/layout'

/**
 * The UI is designed at 1440 px wide and grows with a wider window. It never
 * shrinks: narrower windows let the panels restack instead (see the container
 * queries on each panel). The phone layout is not scaled at all.
 */
const measure = () => uiScale(window.innerWidth, undefined, window.innerHeight)

export function useUiScale() {
  const [scale, setScale] = useState(measure)
  useEffect(() => {
    const on = () => setScale(measure())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return scale
}
