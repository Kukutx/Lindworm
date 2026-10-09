import type { ThreeEvent } from '@react-three/fiber'
import { has } from '../app/config'
import { useStore } from '../store/useStore'
import type { EntityRef, SiteId } from '../types'
import { cam } from './camera'

let canvasEl: HTMLElement | null = null
export const registerCanvas = (el: HTMLElement) => {
  canvasEl = el
  syncCursor()
}

/** Grab hand by default, closed hand while panning, pointer over anything selectable. */
export function syncCursor() {
  if (!canvasEl) return
  canvasEl.style.cursor = cam.dragging ? 'grabbing' : useStore.getState().hover ? 'pointer' : 'grab'
}

/** Pointer hand over something indoors that can be clicked; back to the grab hand otherwise. */
export function pointCursor(on: boolean) {
  if (canvasEl && !cam.dragging) canvasEl.style.cursor = on ? 'pointer' : 'grab'
}

/**
 * Pointer handlers that make a mesh (or group) hoverable and selectable.
 * Pass a getter when the entity behind the mesh can change identity.
 */
export function pickable(target: EntityRef | (() => EntityRef | null)) {
  const get = typeof target === 'function' ? target : () => target
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      if (cam.dragging) return
      useStore.getState().setHover(get())
      syncCursor()
    },
    onPointerOut: () => {
      const ref = get()
      const { hover, setHover } = useStore.getState()
      if (hover && ref && hover.kind === ref.kind && hover.id === ref.id) setHover(null)
      syncCursor()
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      // a click that ends a drag is a pan, not a selection
      if (e.delta > 5) return
      e.stopPropagation()
      const ref = get()
      if (ref) useStore.getState().select(ref)
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      const ref = get()
      if (!ref) return
      // Double-clicking a building walks in; anything else is zoomed in on.
      if (ref.kind === 'site' && has('interior')) useStore.getState().enterSite(ref.id as SiteId)
      else useStore.getState().focusSelection()
    },
  }
}
