import { compile, fill, num, type Value } from './expression'
import type { RouteModel, TwinModel } from './model'
import { turnTo, type Entity, type TwinState } from './state'

/**
 * What a model says would happen, minute by minute: its demo, and the runs of a what-if. Each type's `simulate` works
 * out its things' next properties, in the order written, each seeing the ones before it; what has a route goes along
 * it. A twin that follows a backend is never stepped.
 */

/** The longest step taken at once, in minutes: a formula with `dt` in it is right for small ones. */
const MAX_STEP = 0.5

interface Path {
  points: readonly (readonly [number, number])[]
  /** Metres along to each point; the last is the whole way, back at the first on a loop. */
  at: number[]
  length: number
}
const paths = new WeakMap<RouteModel, Path>()

/** A route as walked: a loop closes on its first point, one that does not goes back the way it came. */
export function pathOf(route: RouteModel): Path {
  let path = paths.get(route)
  if (path) return path
  const points = route.loop ? [...route.points, route.points[0]] : [...route.points, ...route.points.slice(0, -1).reverse()]
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  paths.set(route, (path = { points, at, length: at[at.length - 1] }))
  return path
}

/** Puts something where it stands along its route. */
function place(entity: Entity, path: Path, turn: number) {
  let i = 1
  while (i < path.at.length - 1 && path.at[i] <= entity.along) i++
  const [a, b] = [path.points[i - 1], path.points[i]]
  const k = (entity.along - path.at[i - 1]) / (path.at[i] - path.at[i - 1] || 1)
  entity.x = a[0] + (b[0] - a[0]) * k
  entity.z = a[1] + (b[1] - a[1]) * k
  const want = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI
  const by = turnTo(entity.heading, want)
  entity.heading += Math.max(-turn, Math.min(turn, by))
}

function assign(state: TwinState, entity: Entity, set: Record<string, string>, dt: number) {
  const scope = state.scope(entity, undefined, dt)
  for (const [key, source] of Object.entries(set)) entity.properties[key] = compile(source)(scope)
}

/** Degrees a minute a thing turns at a corner: fast enough to be round it, slow enough to be seen turning. */
const TURN_RATE = 1400
/** Most rounds of its route a thing makes in one step with every stop on the way kept. */
const MOST_ROUNDS = 50

function drive(state: TwinState, entity: Entity, route: RouteModel, speed: number, dt: number) {
  const path = pathOf(route)
  entity.moving = false
  if (entity.wait > 0) {
    entity.wait = Math.max(0, entity.wait - dt)
    return
  }
  let left = Math.max(0, speed) * dt
  // Every point of it in one spot is no way to go.
  if (!(left > 0) || !(path.length > 0)) return
  entity.moving = true
  // What goes round more often than this in one step is only put where it ends up: its stops would be a blur.
  if (left > path.length * MOST_ROUNDS) left %= path.length
  while (left > 0) {
    // The next point it has to wait at, if one comes before this step ends.
    const stop = route.stops
      ?.flatMap((s) => path.points.flatMap((p, i) => (i > 0 && p === route.points[s.at] && path.at[i] > entity.along + 1e-6 ? [{ s, at: path.at[i] }] : [])))
      .sort((a, b) => a.at - b.at)[0]
    if (stop && stop.at <= entity.along + left) {
      left -= stop.at - entity.along
      entity.along = stop.at
      place(entity, path, TURN_RATE * dt)
      if (stop.s.set) assign(state, entity, stop.s.set, dt)
      entity.wait = num(state.value(stop.s.minutes, entity))
      if (entity.wait > 0) return
      continue
    }
    if (entity.along + left < path.length) {
      entity.along += left
      break
    }
    // Round, and on from the start with what is left, where it may have to stop again.
    left -= path.length - entity.along
    entity.along = 0
  }
  place(entity, path, TURN_RATE * dt)
}

/** Sets everything with a route, or only these, on its way: where the model says along it. */
export function prime(state: TwinState, which: Iterable<Entity> = state.entities.values()) {
  for (const entity of which) {
    const route = entity.route ? state.model.routes?.[entity.route] : undefined
    if (!route) continue
    const path = pathOf(route)
    entity.along = (entity.along % 1) * path.length
    place(entity, path, 360)
  }
}

/** Moves the twin on by some minutes. */
export function advance(state: TwinState, minutes: number) {
  for (let left = minutes; left > 1e-9; left -= MAX_STEP) step(state, Math.min(MAX_STEP, left))
}

function step(state: TwinState, dt: number) {
  const { model } = state
  state.clock += dt
  for (const [name, type] of Object.entries(model.types)) {
    const { simulate, speed, status } = type
    for (const entity of state.ofType(name)) {
      const before = status ? state.statusOf(entity) : null
      if (simulate) assign(state, entity, simulate, dt)
      const route = entity.route ? model.routes?.[entity.route] : undefined
      if (route) drive(state, entity, route, speed === undefined ? 60 : num(state.value(speed, entity)), dt)
      if (!status) continue
      const after = state.statusOf(entity)
      const now = after === null ? undefined : status.states[after]
      if (after !== before && now?.say) state.log({ text: now.say, type: name, entity: entity.id, tone: now.tone === 'grey' ? 'blue' : now.tone, params: paramsOf(state, entity, now.say) })
    }
  }
}

/** The formulas of a template worked out now, so that a line in the feed goes on saying what it said. */
export function paramsOf(state: TwinState, entity: Entity, template: string): Record<string, string> {
  const params: Record<string, string> = {}
  template.replace(/\{([^{}]+)\}/g, (whole, inner: string) => ((params[inner] = fill(whole, state.scope(entity), plain)), ''))
  return params
}
const plain = (value: Value, decimals: number | undefined) => (typeof value === 'number' ? value.toFixed(decimals ?? (Number.isInteger(value) ? 0 : 1)) : String(value ?? '–'))

export type CommandOutcome = { ok: true } | { ok: false; reason: 'invalid' | 'not_found' | 'invalid_state' }

/** Carries a command out as the model says, in the demo and in the reference gateway. */
export function carryOut(state: TwinState, command: unknown): CommandOutcome {
  const { type, entity: id, command: name } = (command ?? {}) as { type?: unknown; entity?: unknown; command?: unknown }
  if (type !== 'command' || typeof id !== 'string' || typeof name !== 'string') return { ok: false, reason: 'invalid' }
  const entity = state.entities.get(id)
  if (!entity) return { ok: false, reason: 'not_found' }
  const commands = state.typeOf(entity.type)?.commands ?? {}
  if (!Object.hasOwn(commands, name)) return { ok: false, reason: 'invalid' }
  if (!state.allows(entity, name)) return { ok: false, reason: 'invalid_state' }
  assign(state, entity, commands[name].set, 0)
  const { say } = commands[name]
  if (say) state.log({ text: say, type: entity.type, entity: id, tone: 'blue', params: paramsOf(state, entity, say) })
  return { ok: true }
}

/** Whether a model says what would happen at all: without that it has no demo and no what-if. */
export const canRun = (model: TwinModel) => Object.values(model.types).some((t) => t.simulate) || !!model.entities.some((e) => e.route)
