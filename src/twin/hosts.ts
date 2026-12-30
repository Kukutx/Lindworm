import type { TwinModel } from './model'
import { covers } from './outline'
import type { Entity, TwinState } from './state'

/**
 * Things that stand at another: a patient in a bed, a pallet on a truck, people in a room. Their type names the
 * property that says where (`stands`); this puts them there, in the demo and behind a gateway alike. A system that
 * reports which room something is in, and no coordinates, is enough to show it.
 */

/** Metres left between two that stand side by side. */
const GAP = 0.4
const RAD = Math.PI / 180

/** The types whose things stand at others, each with the property that names what; worked out once a model. */
const standing = new WeakMap<TwinModel, [string, string][]>()
function standsIn(model: TwinModel) {
  let list = standing.get(model)
  if (!list) standing.set(model, (list = Object.entries(model.types).flatMap(([name, { stands }]) => (stands === undefined ? [] : [[name, stands] as [string, string]]))))
  return list
}

/** What a thing stands at now, as it says itself; null for none, or one that is not there. */
export function hostOf(state: TwinState, entity: Entity): Entity | null {
  const stands = state.typeOf(entity.type)?.stands
  const to = stands === undefined ? null : entity.properties[stands]
  const host = typeof to === 'string' ? state.entities.get(to) : undefined
  return host && host !== entity ? host : null
}

/** What stands at a thing. */
export const guestsOf = (state: TwinState, host: Entity): Entity[] => standsIn(state.model).flatMap(([type]) => state.ofType(type).filter((e) => e.host === host.id))

/** Where the nth of some things stands at another, from its middle: at one of its spots, else in rows across its floor. */
function spotAt(state: TwinState, host: Entity, guest: Entity, n: number): readonly [number, number, number] {
  const { spots } = state.typeOf(host.type)!
  if (spots && n < spots.length) {
    const [x, z, y = 0] = spots[n]
    return [x, y, z]
  }
  const [w, , d] = state.sizeOf(host)
  const [gw, , gd] = state.sizeOf(guest)
  const columns = Math.max(1, Math.floor(w / (gw + GAP)))
  const rows = Math.max(1, Math.floor(d / (gd + GAP)))
  const nth = (i: number): readonly [number, number, number] => [((i % columns) + 0.5) * (w / columns) - w / 2, 0, (Math.floor(i / columns) + 0.5) * (d / rows) - d / 2]
  const over = n - (spots?.length ?? 0)
  const { outline, holes } = state.outlineOf(host) ?? {}
  if (outline) {
    let left = over
    for (let i = 0; i < Math.min(columns * rows, 2000); i++) {
      const spot = nth(i)
      if (covers({ outline, holes }, spot[0], spot[2]) && left-- === 0) return spot
    }
  }
  // More than there is room for stand where the first ones do.
  return nth(over % (columns * rows))
}

/**
 * Brings what stands at another to it: on foot, where its type has a speed and it is on the same storey, else at once.
 * `minutes`: how long it has for the way; Infinity puts everything where it belongs.
 */
export function settle(state: TwinState, minutes: number) {
  const list = standsIn(state.model)
  if (!list.length) return
  /** The spots that are taken at each host. */
  const taken = new Map<string, Set<number>>()
  const keep = (host: string, spot: number) => {
    let spots = taken.get(host)
    if (!spots) taken.set(host, (spots = new Set()))
    if (spots.has(spot)) return false
    spots.add(spot)
    return true
  }
  const fresh = new Set<Entity>()
  for (const [type] of list) {
    for (const e of state.ofType(type)) {
      const host = hostOf(state, e)
      if (host && e.host === host.id && keep(host.id, e.spot)) continue
      e.there = false
      // One that stands nowhere moves as its route or its reports have it.
      if (!host && e.host !== null) Object.assign(e, { moving: false, pace: 0 })
      e.host = host?.id ?? null
      if (host) fresh.add(e)
    }
  }
  // Those that were there keep their spots, and who comes takes the first one free.
  for (const e of fresh) {
    e.spot = 0
    while (!keep(e.host!, e.spot)) e.spot++
  }
  const placed = new Set<Entity>()
  const place = (e: Entity) => {
    if (placed.has(e)) return
    // Marked before its host is looked at: two that stand at each other go round once and no further.
    placed.add(e)
    const host = e.host === null ? undefined : state.entities.get(e.host)
    if (!host) return
    place(host)
    go(state, e, host, minutes)
  }
  for (const [type] of list) for (const e of state.ofType(type)) place(e)
  // A speed may have asked what is where, and that is no longer so.
  state.touch()
}

function go(state: TwinState, e: Entity, host: Entity, minutes: number) {
  const [sx, sy, sz] = spotAt(state, host, e, e.spot)
  const [sin, cos] = [Math.sin(host.heading * RAD), Math.cos(host.heading * RAD)]
  const [x, y, z] = [host.x + sx * cos + sz * sin, host.y + sy, host.z - sx * sin + sz * cos]
  let near = true
  if (e.place !== host.place) {
    // Its position is from the origin of the place it is in: from another's, the same spot has other figures.
    const from = state.model.places.find((p) => p.id === e.place)?.origin
    const to = state.model.places.find((p) => p.id === host.place)?.origin
    if (from && to) {
      e.x += from[0] - to[0]
      e.z += from[1] - to[1]
    } else near = false
    e.place = host.place
    state.touch()
  }
  if (e.floor !== host.floor) {
    e.floor = host.floor
    near = false
  }
  const { speed } = state.typeOf(e.type)!
  const [dx, dz] = [x - e.x, z - e.z]
  const far = Math.hypot(dx, dz)
  const pace = e.there || !near || speed === undefined || minutes === Infinity ? Infinity : Math.max(0, Number(state.value(speed, e)) || 0) * minutes
  if (far > pace) {
    e.moving = pace > 0
    e.pace = pace > 0 ? pace / minutes : 0
    e.x += (dx / far) * pace
    e.z += (dz / far) * pace
    e.heading = (Math.atan2(dx, dz) * 180) / Math.PI
    return
  }
  e.moving = !!e.there && host.moving
  e.pace = e.moving ? host.pace : 0
  e.there = true
  e.x = x
  e.y = y
  e.z = z
  e.heading = host.heading
}
