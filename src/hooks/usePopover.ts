import { useEffect, useRef, useState, type FocusEvent } from 'react'

/**
 * A button that opens a small menu beside it. Opened, the focus moves into the
 * menu; Esc, a press outside or tabbing past its last item closes it, and the
 * focus goes back to the button when it was inside the menu. A change of the
 * window's width closes it too.
 *
 * Put `root` on the element holding both, with `onBlur`; `trigger` on the
 * button and `panel` on the menu, which needs `tabIndex={-1}`.
 */
export function usePopover() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const close = () => {
    const back = !!root.current?.contains(document.activeElement)
    setOpen(false)
    if (back) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    // Esc closes the menu first, rather than also clearing the selection behind it.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    // A window made wider or narrower may hide its button, and the menu with it. Only the
    // width counts: a phone's bars and keyboard change the height alone.
    const width = window.innerWidth
    const resized = () => {
      if (window.innerWidth !== width) setOpen(false)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', resized)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', resized)
    }
  }, [open])

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }

  return { open, setOpen, close, root, trigger, panel, onBlur }
}
