import { useEffect } from 'react'
import { inPhoneLayout } from '../app/layout'
import { useStore } from '../store/useStore'

const GUARD = 'lindworm:back'
const isGuard = (state: unknown) => (state as { guard?: unknown } | null)?.guard === GUARD

/** What Back closes first: the card, then the hall. Says whether there was any. */
function closeOne() {
  const { selection, inside, select, exitSite } = useStore.getState()
  if (selection) select(null)
  else if (inside) exitSite()
  else return false
  return true
}
const covered = () => {
  const { selection, inside } = useStore.getState()
  return selection !== null || inside !== null
}

/**
 * On a phone, Back closes the open card, or steps out of a hall, before it leaves the page. While either is open one entry
 * more stands in the history; Back takes that and stays. A card closed in another way leaves the entry, and the next Back
 * goes past it. Not in a frame, whose history is the host page's too, nor before anyone has touched the page, when a
 * browser takes no notice of such an entry.
 */
export function useBack() {
  useEffect(() => {
    if (window.parent !== window) return
    let guarded = isGuard(history.state)
    const guard = () => {
      if (guarded || !covered() || !inPhoneLayout() || navigator.userActivation?.hasBeenActive === false) return
      guarded = true
      history.pushState({ guard: GUARD }, '')
    }
    const back = (e: PopStateEvent) => {
      guarded = isGuard(e.state)
      // Forward again, on to an entry of its own: there is nothing to do.
      if (guarded) return
      if (closeOne()) guard()
      else history.back()
    }
    const stop = useStore.subscribe(guard)
    window.addEventListener('popstate', back)
    return () => {
      stop()
      window.removeEventListener('popstate', back)
    }
  }, [])
}
