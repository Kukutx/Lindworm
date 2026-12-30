import type { RootState, ThreeEvent } from '@react-three/fiber'
import type { Intersection, Object3D } from 'three'
import { domain, isSite, type Ref } from '../domain'
import { useStore } from '../store/useStore'

type Get = (e: ThreeEvent<PointerEvent | MouseEvent>) => Ref | null

/** What each click handler of the scene picks. */
const picks = new WeakMap<object, Get>()

/** Notes what a click handler picks, so that a finger's tap beside it can be given to it. */
export function picksBy<F extends object>(onClick: F, get: Get): F {
  picks.set(onClick, get)
  return onClick
}

/** How far from a finger's tap something is still meant, in px: a target of 44 across, as for the controls. */
const REACH = 22
/** Where to look, ring by ring, the nearest first; one turned against the next. */
const ringsWithin = (reach: number) =>
  [0.3, 0.6, 1].flatMap((share, ring) => {
    const n = 6 + ring * 4
    return Array.from({ length: n }, (_, i): [number, number] => {
      const a = ((i + ring / 2) / n) * Math.PI * 2
      return [Math.cos(a) * share * reach, Math.sin(a) * share * reach]
    })
  })

type Handled = Object3D & { __r3f?: { eventCount: number; handlers: { onClick?: object } } }
/** What a click there would come to, by the nearest of its parents that takes clicks; null where it goes through to what is behind. */
function whatIs(hit: Intersection): 'thing' | 'other' | null {
  for (let o: Handled | null = hit.object; o; o = o.parent) {
    if (!o.__r3f?.eventCount) continue
    const get = picks.get(o.__r3f.handlers.onClick ?? {})
    // The racks indoors have a label and nothing to pick.
    if (!get) return 'other'
    const ref = get({ ...hit, eventObject: o } as unknown as ThreeEvent<MouseEvent>)
    return ref && (isSite(ref) || domain().kinds[ref.kind]?.background ? 'other' : 'thing')
  }
  return null
}

/**
 * Where a tap at (x, z px) is to be taken: where it is, or, with nothing to pick there, at the nearest thing within a
 * finger's reach. `at` says what is there: a thing, something that is none (a wall, a place's building), or nothing.
 * A building or a rack is large and was perhaps meant, so beside one the reach is half; the whole network shows
 * places to choose from, and a tap on one is that.
 */
export function aim(x: number, y: number, at: (x: number, y: number) => 'thing' | 'other' | null, overview: boolean): [number, number] {
  const here = at(x, y)
  if (here === 'thing' || (here && overview)) return [x, y]
  for (const [dx, dy] of ringsWithin(here ? REACH / 2 : REACH)) if (at(x + dx, y + dy) === 'thing') return [x + dx, y + dy]
  return [x, y]
}

/**
 * Leaves out what a pointer would come to nothing on (a place's floor, the walls of a storey not shown), so that a
 * click there is one on open ground and lets go of the pick (`events.filter` of React Three Fiber).
 */
export const filter = (hits: Intersection[]) => hits.filter((hit) => whatIs(hit) !== null)

let finger = false

/**
 * Sets the ray for an event on the canvas (`events.compute` of React Three Fiber): through the point it is at, except
 * for a finger's tap, which picks what is within its reach. A mouse points exactly.
 */
export function compute(event: PointerEvent | MouseEvent, state: RootState) {
  const { pointer, raycaster, camera, size, internal } = state
  const through = (x: number, y: number) => {
    pointer.set((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
  }
  const { offsetX: x, offsetY: y } = event
  through(x, y)
  if (event.type === 'pointerdown') finger = (event as PointerEvent).pointerType === 'touch'
  if (event.type !== 'click' || !finger) return
  // One that ends a drag picks nothing.
  if (Math.hypot(x - internal.initialClick[0], y - internal.initialClick[1]) > 5) return
  const nearest = (px: number, py: number) => {
    through(px, py)
    return raycaster.intersectObjects(internal.interaction, true)
  }
  const to = aim(
    x,
    y,
    (px, py) => {
      for (const hit of nearest(px, py)) {
        const what = whatIs(hit)
        if (what) return what
      }
      return null
    },
    useStore.getState().overview,
  )
  if (to[0] === x && to[1] === y) return through(x, y)
  // A click counts only on what was under the finger as it came down; what it is given to was within its reach.
  for (const hit of nearest(...to)) for (let o: Object3D | null = hit.object; o; o = o.parent) if (!internal.initialHits.includes(o)) internal.initialHits.push(o)
}
