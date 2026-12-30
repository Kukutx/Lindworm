import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** The fade at an end past which there is more, in px. */
const FADE = 36
/** What an arrow at that end takes of it: the fade is over there, so that no letter lies under the arrow. */
const ARROW = 20

interface Extent {
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
}

/**
 * A row of tabs that scrolls sideways when it is wider than its place: which of its ends have more past them, the mask
 * that fades the tabs out there, so the row reads as one that goes on, and the handler that keeps both as it scrolls.
 * The tab `shown` is brought into view however it came to show: by a click, a key, an address or an alert. `words` is what
 * the tabs say: the row is measured again when that changes, not on every tick, and as its place changes size. `arrows`:
 * there is one at an end that has more.
 */
export function useStripEnds<T extends HTMLElement>(shown: string, words: string, arrows = false) {
  const strip = useRef<T>(null)
  const [ends, setEnds] = useState({ left: false, right: false })
  const measure = useCallback(() => {
    const el = strip.current
    const left = !!el && el.scrollLeft > 1
    const right = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setEnds((was) => (was.left === left && was.right === right ? was : { left, right }))
  }, [])
  useLayoutEffect(() => {
    const el = strip.current
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]')
    // Only the row is moved: `scrollIntoView` would move whatever the row lies in as well.
    if (el && tab) el.scrollLeft = inView(tab.offsetLeft - (tab.offsetParent === el ? 0 : el.offsetLeft), tab.offsetWidth, el)
    measure()
  }, [measure, shown, words])
  useEffect(() => {
    const el = strip.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [measure, words])
  return { strip, ends, measure, maskImage: stripMask(ends, arrows ? ARROW : 0) }
}

/** The mask over a strip with more past these ends, nothing left of the tabs in the last `clear` px; none where all of it shows. */
export const stripMask = ({ left, right }: { left: boolean; right: boolean }, clear = 0) =>
  left || right ? `linear-gradient(to right, ${left ? `transparent ${clear}px, #000 ${FADE}px` : '#000'}, ${right ? `#000 calc(100% - ${FADE}px), transparent calc(100% - ${clear}px)` : '#000'})` : undefined

/** How far along a strip has to be for what lies `width` wide at `left` to stand clear of the fades: where it is, if that does. */
export function inView(left: number, width: number, { scrollLeft, clientWidth, scrollWidth }: Extent) {
  const least = left + width + FADE - clientWidth
  const most = left - FADE
  return Math.max(0, Math.min(scrollWidth - clientWidth, Math.min(most, Math.max(least, scrollLeft))))
}

/** How far a turn of the wheel takes a strip sideways, or 0 to leave it to the page: at its end, or where all of it shows. */
export function wheelAlong(e: { deltaX: number; deltaY: number; ctrlKey: boolean }, { scrollLeft, clientWidth, scrollWidth }: Extent) {
  // Sideways the browser scrolls it itself; with Ctrl the wheel zooms.
  if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return 0
  return (e.deltaY > 0 ? scrollWidth - clientWidth - scrollLeft : scrollLeft) > 1 ? e.deltaY : 0
}
