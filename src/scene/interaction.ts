import type { ThreeEvent } from '@react-three/fiber'
import { has } from '../app/config'
import { useStore } from '../store/useStore'
import { domain, isSite, type Ref } from '../domain'
import { cam, panBy, turnBy, zoomBy } from './camera'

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
 * Pass a getter when the entity behind the mesh can change identity, or is one of many drawn by it (`instanceId`).
 */
export function pickable(target: Ref | ((e: ThreeEvent<PointerEvent | MouseEvent>) => Ref | null)) {
  const get = typeof target === 'function' ? target : () => target
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      if (cam.dragging) return
      useStore.getState().setHover(get(e))
      syncCursor()
    },
    onPointerOut: (e: ThreeEvent<PointerEvent>) => {
      const ref = get(e)
      const { hover, setHover } = useStore.getState()
      if (hover && ref && hover.kind === ref.kind && hover.id === ref.id) setHover(null)
      syncCursor()
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      // a click that ends a drag is a pan, not a selection
      if (e.delta > 5) return
      e.stopPropagation()
      const ref = get(e)
      if (ref) useStore.getState().select(ref)
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      const ref = get(e)
      if (!ref) return
      // Double-clicking a building walks in; anything else is zoomed in on.
      if (isSite(ref) && has('interior') && domain().interior?.has(ref.id)) useStore.getState().enterSite(ref.id)
      else useStore.getState().focusSelection()
    },
  }
}

/**
 * What a mouse and fingers on the canvas do to the view: a drag pans, the wheel zooms, a right-drag (or
 * shift-drag) turns it; one finger pans, two pinch to zoom and twist to turn. The moves are followed on the
 * window, so a drag carries on off the canvas. Returns the way to stop.
 */
export function steer(el: HTMLElement) {
  let drag: { x: number; y: number; rotate: boolean; moved: number } | null = null
  // Fingers on the glass: one pans, two pinch to zoom and twist to turn.
  const touches = new Map<number, { x: number; y: number }>()
  let pinch: { distance: number; angle: number } | null = null
  const span = () => {
    const [a, b] = [...touches.values()]
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) }
  }
  const grab = () => {
    if (cam.dragging) return
    cam.dragging = true
    // taking the wheel ends any follow
    if (cam.follow) useStore.getState().toggleFollow()
    useStore.getState().setHover(null)
    syncCursor()
  }

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size === 2) {
        pinch = span()
        drag = null
        grab()
        return
      }
    }
    if (e.button !== 0 && e.button !== 2) return
    drag = { x: e.clientX, y: e.clientY, rotate: e.button === 2 || e.shiftKey, moved: 0 }
  }
  const move = (e: PointerEvent) => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch && touches.size === 2) {
        const now = span()
        if (pinch.distance > 0) zoomBy(now.distance / pinch.distance)
        let turn = now.angle - pinch.angle
        if (turn > Math.PI) turn -= Math.PI * 2
        if (turn < -Math.PI) turn += Math.PI * 2
        // About the middle of the room the panels leave, as the buttons turn it.
        turnBy(-turn)
        pinch = now
        return
      }
    }
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag.x = e.clientX
    drag.y = e.clientY
    drag.moved += Math.abs(dx) + Math.abs(dy)
    if (drag.moved < 5) return
    grab()
    if (drag.rotate) turnBy(-dx * 0.006)
    else panBy(dx, dy)
  }
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId)
    pinch = null
    drag = null
    // Lifting one of two fingers leaves the other to carry on panning.
    const rest = [...touches.values()][0]
    if (rest) {
      drag = { x: rest.x, y: rest.y, rotate: false, moved: 5 }
      return
    }
    if (cam.dragging) {
      cam.dragging = false
      cam.dragEndedAt = performance.now()
      syncCursor()
    }
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    zoomBy(Math.exp(-e.deltaY * 0.0011))
  }
  const menu = (e: Event) => e.preventDefault()

  el.addEventListener('pointerdown', down)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  el.addEventListener('wheel', wheel, { passive: false })
  el.addEventListener('contextmenu', menu)
  return () => {
    el.removeEventListener('pointerdown', down)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    el.removeEventListener('wheel', wheel)
    el.removeEventListener('contextmenu', menu)
  }
}
