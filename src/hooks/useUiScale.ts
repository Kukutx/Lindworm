import { useEffect, useState } from 'react'

/**
 * The UI is designed at 1440 px wide and scales with the window. It never
 * shrinks below a legible size: narrower windows keep that floor and let the
 * panels restack instead (see the container queries on each panel).
 */
const measure = () => Math.max(0.6, Math.min(1.5, window.innerWidth / 1440))

export function useUiScale() {
  const [scale, setScale] = useState(measure)
  useEffect(() => {
    const on = () => setScale(measure())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return scale
}
