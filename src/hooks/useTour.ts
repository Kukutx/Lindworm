import { useEffect } from 'react'
import { SITE_ORDER } from '../data/sites'
import { reducedMotion } from '../app/motion'
import { rotateBy } from '../scene/camera'
import { useStore } from '../store/useStore'

/** Seconds spent on each stop. */
const DWELL = 14
/** Radians per second the scene turns while it is on show. */
const DRIFT = 0.035

/**
 * Unattended tour for a wall display or a demo: the network, then each site in
 * turn, the scene turning slowly all the while. It ends the moment anyone
 * touches the view.
 */
export function useTour() {
  const tour = useStore((s) => s.tour)

  useEffect(() => {
    if (!tour) return
    const store = () => useStore.getState()
    // Stops: the overview first, then every site.
    const stops = [null, ...SITE_ORDER]
    let stop = store().overview ? 0 : Math.max(0, stops.indexOf(store().activeSite))
    const visit = () => {
      const id = stops[stop % stops.length]
      if (id) store().goToSite(id)
      else store().goOverview()
    }
    visit()

    let frame = 0
    let last = performance.now()
    let dwell = 0
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      // The slow turn is decoration; the visits are the point. About the middle of the room the panels leave, as the buttons turn it.
      if (!reducedMotion()) rotateBy(DRIFT * dt)
      dwell += dt
      if (dwell >= DWELL) {
        dwell = 0
        stop++
        visit()
      }
    }
    frame = requestAnimationFrame(loop)

    const end = (e: Event) => {
      // The key that starts the tour must not also end it.
      if (e instanceof KeyboardEvent && (e.key === 't' || e.key === 'T')) return
      store().setTour(false)
    }
    const events = ['pointerdown', 'wheel', 'keydown'] as const
    // Listen from the next tick, so the click that started the tour is not counted.
    const arm = setTimeout(() => events.forEach((name) => window.addEventListener(name, end, { passive: true })), 0)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(arm)
      events.forEach((name) => window.removeEventListener(name, end))
    }
  }, [tour])
}
