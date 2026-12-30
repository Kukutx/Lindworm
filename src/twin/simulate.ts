import { compile, fill, num, readPath, referencesOf, talliesOf, truthy, whereaboutsOf, type Formula, type Tally, type Value } from './expression'
import { settle } from './hosts'
import { inputProblem, type ArrivalModel, type RouteModel, type TwinModel, type TypeModel } from './model'
import { turnTo, type Entity, type TwinState } from './state'

/**
 * What a model says would happen, minute by minute: its demo, and the runs of a what-if. Each type's `simulate` works
 * out its things' next properties, in the order written, each seeing the ones before it; what has a route goes along
 * it. What a formula adds up over many things is as it stood before its type's turn, so that the order things are listed
 * in decides nothing, and a sum is worked out once and not for each of them. A twin that follows a backend is never
 * stepped.
 */

/**
 * The longest step taken at once, in minutes, where the model does not say (`clock.step`): a formula with `dt` in it is
 * right for small ones.
 */
export const MAX_STEP = 0.5

interface Path {
  points: readonly (readonly [number, number])[]
  /** Metres along to each point; the last is the whole way, back at the first on a loop. */
  at: number[]
  length: number
  /** Every point it waits at on the way round, in the order it comes to them. */
  stops: { at: number; stop: NonNullable<RouteModel['stops']>[number] }[]
}
const paths = new WeakMap<RouteModel, Path>()

/** A route as walked: a loop closes on its first point, one that does not goes back the way it came. */
export function pathOf(route: RouteModel): Path {
  let path = paths.get(route)
  if (path) return path
  const points = route.loop ? [...route.points, route.points[0]] : [...route.points, ...route.points.slice(0, -1).reverse()]
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const stops = (route.stops ?? []).flatMap((stop) => points.flatMap((p, i) => (i > 0 && p === route.points[stop.at] ? [{ stop, at: at[i] }] : []))).sort((a, b) => a.at - b.at)
  paths.set(route, (path = { points, at, length: at[at.length - 1], stops }))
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

/** Properties and the formulas of their next values, read once for all the things that have them. */
const programs = new WeakMap<Record<string, string>, [string, Formula][]>()
function programOf(set: Record<string, string>) {
  let program = programs.get(set)
  if (!program) programs.set(set, (program = Object.entries(set).map(([key, source]) => [key, compile(source)])))
  return program
}
function assign(entity: Entity, program: [string, Formula][], scope: ReturnType<TwinState['scope']>) {
  for (const step of program) entity.properties[step[0]] = step[1](scope)
}

/** What the formulas of a type's turn add up, and whose whereabouts they ask for, its things' routes with them. */
const asked = new WeakMap<TypeModel, [Tally[], ReturnType<typeof whereaboutsOf>]>()
function askedIn(model: TwinModel, type: TypeModel) {
  let all = asked.get(type)
  if (!all) {
    const stops = Object.values(model.routes ?? {}).flatMap((r) => r.stops ?? [])
    const formulas = [...Object.values(type.simulate ?? {}), type.speed, type.status?.value, ...stops.flatMap((s) => [s.minutes, ...Object.values(s.set ?? {})])].filter((f) => typeof f === 'string')
    asked.set(type, (all = [formulas.flatMap(talliesOf), formulas.flatMap(whereaboutsOf)]))
  }
  return all
}

/* ---------------------------------------------------------------- */
/*  What the feed is told of the states things come to be in          */
/* ---------------------------------------------------------------- */
/** The types with a state that is said in the feed, and whether it depends on more than the thing's own figures. */
const sayers = new WeakMap<TwinModel, Map<string, boolean>>()
function sayersOf(model: TwinModel) {
  let all = sayers.get(model)
  if (!all) {
    sayers.set(model, (all = new Map()))
    for (const [name, { status }] of Object.entries(model.types)) {
      if (!status || !Object.values(status.states).some((s) => s.say)) continue
      const { names, members, calls } = referencesOf(status.value)
      all.set(name, members.length > 0 || calls.length > 0 || names.has('moving') || names.has('pace') || names.has('clock'))
    }
  }
  return all
}

/** Notes how things are, where that has not been done yet, so that what changes from here on can be told. */
export function note(state: TwinState) {
  if (state.stood) return
  state.stood = new Map()
  for (const type of sayersOf(state.model).keys()) tell(state, state.ofType(type))
}
/** Whether a type's state depends on others too: it is only told of once they have all been heard. */
export const dependsOnOthers = (model: TwinModel, type: string) => sayersOf(model).get(type) === true
/** Tells the feed which of these have come to be in a state its type has a line for. How one is when first seen is no news. */
export function tell(state: TwinState, things: Iterable<Entity>) {
  const stood = (state.stood ??= new Map())
  for (const entity of things) {
    if (!sayersOf(state.model).has(entity.type)) continue
    const before = stood.get(entity.id)
    const after = state.statusOf(entity)
    if (after === (before ?? null)) continue
    if (after === null) stood.delete(entity.id)
    else stood.set(entity.id, after)
    const now = after === null ? undefined : state.typeOf(entity.type)!.status!.states[after]
    if (before !== undefined && now?.say) state.log({ text: now.say, type: entity.type, entity: entity.id, tone: now.tone === 'grey' ? 'blue' : now.tone, params: paramsOf(state, entity, now.say) })
  }
}
/** The same of all whose state depends on others, or on the hour: it changes without anything being said of them. */
export function tellRest(state: TwinState) {
  for (const [type, depends] of sayersOf(state.model)) if (depends) tell(state, state.ofType(type))
}

/** Degrees a minute a thing turns at a corner: fast enough to be round it, slow enough to be seen turning. */
const TURN_RATE = 1400
/** Most rounds of its route a thing makes in one step with every stop on the way kept. */
const MOST_ROUNDS = 50

function drive(state: TwinState, entity: Entity, route: RouteModel, speed: number, dt: number) {
  const path = pathOf(route)
  entity.moving = false
  entity.pace = 0
  if (entity.wait > 0) {
    entity.wait = Math.max(0, entity.wait - dt)
    return
  }
  let left = Math.max(0, speed) * dt
  // Every point of it in one spot is no way to go.
  if (!(left > 0) || !(path.length > 0)) return
  entity.moving = true
  entity.pace = speed
  // What goes round more often than this in one step is only put where it ends up: its stops would be a blur.
  if (left > path.length * MOST_ROUNDS) left %= path.length
  while (left > 0) {
    // The next point it has to wait at, if one comes before this step ends.
    const stop = path.stops.find((s) => s.at > entity.along + 1e-6)
    if (stop && stop.at <= entity.along + left) {
      left -= stop.at - entity.along
      entity.along = stop.at
      place(entity, path, TURN_RATE * dt)
      const scope = state.scope(entity, undefined, dt)
      if (stop.stop.set) assign(entity, programOf(stop.stop.set), scope)
      entity.wait = num(compile(stop.stop.minutes)(scope))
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

/** Sets everything with a route, or only these, on its way: where the model says along it. What stands at another is put there. */
export function prime(state: TwinState, which: Iterable<Entity> = state.entities.values()) {
  for (const entity of which) {
    const route = entity.route ? state.model.routes?.[entity.route] : undefined
    if (!route) continue
    const path = pathOf(route)
    entity.along = (entity.along % 1) * path.length
    place(entity, path, 360)
  }
  settle(state, Infinity)
}

/** Moves the twin on by some minutes. */
export function advance(state: TwinState, minutes: number) {
  const most = state.model.clock?.step ?? MAX_STEP
  for (let left = minutes; left > 1e-9; left -= most) step(state, Math.min(most, left))
}

/** Most of one kind that come in one step: past it a rate is a slip of the pen. */
const MOST_AT_ONCE = 100

/** How many of something come in a step, if so many do on average: Poisson's, as for anything that comes by itself. */
function drawn(state: TwinState, mean: number) {
  if (!(mean > 0)) return 0
  // Of a great many, the average is near enough, and the way below would run out of digits.
  if (mean > 30) return Math.min(MOST_AT_ONCE, Math.round(mean))
  const until = Math.exp(-mean)
  let n = 0
  for (let p = state.rand(); p > until && n < MOST_AT_ONCE; p *= state.rand()) n++
  return n
}

function arrive(state: TwinState, arrivals: readonly ArrivalModel[], dt: number) {
  for (const { type, id, place: where, floor, at, rate, set, most = 500 } of arrivals) {
    const n = Math.min(drawn(state, num(compile(rate)(state.scope(null, undefined, dt))) * dt), most - state.ofType(type).length)
    for (let i = 0; i < n; i++) {
      const next = (state.arrived[id] = (state.arrived[id] ?? 0) + 1)
      const entity = state.arrive(id.replace('{n}', String(next)), { type, place: where, floor, at })
      if (!entity) continue
      if (set) assign(entity, programOf(set), state.scope(entity, undefined, dt))
      // Whatever state it comes in is news.
      if (sayersOf(state.model).has(type)) state.stood!.set(entity.id, '')
      tell(state, [entity])
    }
  }
}

function step(state: TwinState, dt: number) {
  const { model } = state
  note(state)
  state.clock += dt
  if (model.arrivals) {
    state.touch()
    arrive(state, model.arrivals, dt)
  }
  for (const [name, type] of Object.entries(model.types)) {
    const { simulate, speed, leaves } = type
    const things = state.ofType(name)
    if (!things.length || !(simulate || leaves !== undefined || speed !== undefined || things.some((e) => e.route))) continue
    // The types before it have changed, and what they come to with them.
    state.touch()
    state.gather(...askedIn(model, type))
    const program = simulate ? programOf(simulate) : null
    const rate = speed === undefined ? null : compile(speed)
    const scope = state.scope(null, undefined, dt)
    // One whose state depends on others is looked at once they have all had their turn.
    const last = sayersOf(model).get(name)
    for (const entity of things) {
      if (program) assign(entity, program, scope.of(entity))
      const route = entity.route ? model.routes?.[entity.route] : undefined
      if (route) drive(state, entity, route, rate ? num(rate(scope.of(entity))) : 60, dt)
      if (last === false) tell(state, [entity])
    }
    if (leaves === undefined) continue
    // Who has gone counts for the next type already.
    state.touch()
    const goes = compile(leaves)
    const going = things.filter((e) => truthy(goes(scope.of(e))))
    if (last) tell(state, going)
    for (const entity of going) state.remove(entity.id)
  }
  state.touch()
  settle(state, dt)
  tellRest(state)
}

/** The formulas of a template worked out now, so that a line in the feed goes on saying what it said. */
export function paramsOf(state: TwinState, entity: Entity, template: string, input?: Readonly<Record<string, Value>>): Record<string, string> {
  const params: Record<string, string> = {}
  template.replace(/\{([^{}]+)\}/g, (whole, inner: string) => ((params[inner] = fill(whole, state.scope(entity, undefined, 0, input), plain)), ''))
  return params
}
const plain = (value: Value, decimals: number | undefined) => (typeof value === 'number' ? value.toFixed(decimals ?? (Number.isInteger(value) ? 0 : 1)) : String(value ?? '–'))

export type CommandOutcome = { ok: true } | { ok: false; reason: 'invalid' | 'not_found' | 'invalid_state' }

/** Carries a command out as the model says, in the demo and in the reference gateway. */
export function carryOut(state: TwinState, command: unknown): CommandOutcome {
  const { type, entity: id, command: name, inputs } = (command ?? {}) as { type?: unknown; entity?: unknown; command?: unknown; inputs?: unknown }
  if (type !== 'command' || typeof id !== 'string' || typeof name !== 'string') return { ok: false, reason: 'invalid' }
  const entity = state.entities.get(id)
  if (!entity) return { ok: false, reason: 'not_found' }
  const commands = state.typeOf(entity.type)?.commands ?? {}
  if (!Object.hasOwn(commands, name)) return { ok: false, reason: 'invalid' }
  if (!state.allows(entity, name)) return { ok: false, reason: 'invalid_state' }
  const { set, say } = commands[name]
  if (inputProblem(commands[name], inputs) !== null) return { ok: false, reason: 'invalid' }
  const given = (inputs ?? {}) as Record<string, Value>
  for (const step of programOf(set)) {
    const { type, by, property } = readPath(step[0])
    const reached = property === null ? [entity] : state.ofType(type).filter((e) => (by === null ? e.place === entity.place : e.properties[by] === id))
    // All of them from what was before, then all at once.
    const values = reached.map((e) => step[1](state.scope(e, undefined, 0, given)))
    reached.forEach((e, i) => (e.properties[property ?? step[0]] = values[i]))
    // The next one may add up what this one changed, whether or not anyone has asked for that sum before.
    state.touch()
  }
  if (say) state.log({ text: say, type: entity.type, entity: id, tone: 'blue', params: paramsOf(state, entity, say, given) })
  // What a command brings about is no news to whoever gave it.
  state.stood = null
  return { ok: true }
}

/** Whether a model says what would happen at all: without that it has no demo and no what-if. */
export const canRun = (model: TwinModel) => Object.values(model.types).some((t) => t.simulate || t.leaves !== undefined) || !!model.arrivals?.length || model.entities.some((e) => e.route)
