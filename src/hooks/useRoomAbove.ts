import { useEffect, type RefObject } from 'react'

/**
 * Publishes how much of the layout, from its foot, `panel` takes with a gap
 * above it, as the CSS variable `name` on the layout: the detail card and the
 * camera controls above it stop there on a short window and scroll instead of
 * running under it. With `under`, only while that says the panel reaches under
 * them.
 */
export function useRoomAbove(panel: RefObject<HTMLElement | null>, name: `--${string}`, under?: (panel: HTMLElement, layout: HTMLElement) => boolean) {
  useEffect(() => {
    const el = panel.current
    const root = el?.parentElement
    if (!el || !root) return
    const measure = () => {
      if (under && !under(el, root)) root.style.removeProperty(name)
      else root.style.setProperty(name, `${root.clientHeight - el.offsetTop + 12}px`)
    }
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(root)
    return () => {
      watch.disconnect()
      root.style.removeProperty(name)
    }
  }, [panel, name, under])
}
