import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * The height of `el`, kept current through a ResizeObserver; Infinity until it is first measured. (Drawing a change in
 * the frame that made it, with flushSync, set off "ResizeObserver loop" errors on every resize; a frame late is the
 * lesser harm.)
 */
export function useHeight(el: RefObject<{ clientHeight: number } | null>) {
  const [height, setHeight] = useState(Infinity)
  useLayoutEffect(() => {
    const node = el.current
    if (!node) return
    const measure = () => setHeight(node.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(node as unknown as Element)
    return () => watch.disconnect()
  }, [el])
  return height
}

/**
 * Reports the size `el` is drawn at (`report`, with `fresh` the first time for each `key`, such as the hall stepped
 * into), and again as it changes; only once it is `ready`, as when what it holds depends on a room still being
 * measured: the first report is then of what it really draws, not of what it draws before it knows its room.
 */
export function useDrawnSize(
  el: RefObject<{ offsetWidth: number; offsetHeight: number } | null>,
  ready: boolean,
  key: unknown,
  report: (w: number, h: number, fresh: boolean) => void,
) {
  useLayoutEffect(() => {
    const node = el.current
    if (!node || !ready) return
    const measure = (fresh = false) => report(node.offsetWidth, node.offsetHeight, fresh)
    measure(true)
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => measure())
    watch.observe(node as unknown as Element)
    return () => watch.disconnect()
  }, [el, ready, key, report])
}
