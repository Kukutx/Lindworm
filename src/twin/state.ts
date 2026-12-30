import { compile, num, readPath, SPACE_FUNCTIONS, talliesOf, truthy, type Scope, type Tally, type Value } from './expression'
import { readingsOf, type EntityModel, type TwinModel, type TypeModel } from './model'
import type { EntityPatch } from './protocol'
import type { Json } from './recorder'
import { Motions } from './motion'
import { footprintOf, Ground } from './space'

/** One thing of a twin, as it is now. Its position is in metres from its place's origin, its heading in degrees. */
export interface Entity {
  id: string
  type: string
  place: string | null
  properties: Record<string, Value>
  x: number
  y: number
  z: number
  heading: number
  /** The storey it stands on; its height is measured from there. */
  floor: string | null
  /** Its own size, where that is not its type's. */
  size: [number, number, number] | null
  /** What it stands at (`TypeModel.stands`), which of the spots there is its own, and whether it has got there. */
  host: string | null
  spot: number
  there: boolean
  route: string | null
  /** Metres along its route, and minutes it still waits where it is. */
  along: number
  wait: number
  /** Whether it was moving when last looked at. */
  moving: boolean
  /** How fast, in metres a minute. */
  pace: number
  /** When a backend last spoke of it, in ms since 1970; null for what only the model says. */
  at: number | null
}

export interface TwinEvent {
  id: number
  at: number
  text: string
  /** The entity's id and type it is about. */
  type: string | null
  entity: string | null
  tone: 'green' | 'blue' | 'amber' | 'red'
  params?: Record<string, string>
}

const MAX_EVENTS = 40

/** What recordings made before things had storeys, sizes, hosts and a pace do not say. */
const BEFORE: Pick<Entity, 'floor' | 'size' | 'host' | 'spot' | 'there' | 'pace'> = { floor: null, size: null, host: null, spot: 0, there: false, pace: 0 }

/** What a property of many things comes to. Nothing reported has no part in it, or would be the lowest of all. */
interface Sum {
  things: number
  known: number
  sum: number
  high: number
  low: number
}
const NONE: Sum = { things: 0, known: 0, sum: 0, high: -Infinity, low: Infinity }
/** Of all of them, and of each group: those in one place, or those tied to one thing. */
interface Groups<T> {
  all: T
  of: Map<string | null, T>
}

/** What a formula sees: a thing or none, the places it is asked of, and what a command was given. */
class View implements Scope {
  about: Entity | null
  /** The places it takes in; null for all of them. */
  within: readonly string[] | null
  /** The one place, where there is only one: most formulas are asked of a thing in its own. */
  here: string | null
  readonly dt: number
  private readonly state: TwinState
  private readonly input: Readonly<Record<string, Value>> | undefined
  constructor(state: TwinState, about: Entity | null, within: readonly string[] | null | undefined, dt: number, input?: Readonly<Record<string, Value>>) {
    this.state = state
    this.about = about
    this.within = within ?? null
    this.here = within === undefined ? (about?.place ?? null) : within?.length === 1 ? within[0] : null
    this.dt = dt
    this.input = input
  }
  /** The same question asked of the next thing, in its own place. */
  of(entity: Entity) {
    this.about = entity
    this.here = entity.place
    return this
  }
  name(name: string): Value {
    switch (name) {
      case 'dt':
        return this.dt
      case 'clock':
        return this.state.clock % 1440
      case 'seconds':
        return this.state.seconds
    }
    return this.about ? own(this.about, name) : null
  }
  member(name: string, property: string): Value {
    if (name === 'input') return this.input && Object.hasOwn(this.input, property) ? this.input[property] : null
    const other = this.about ? this.state.entities.get(String(own(this.about, name))) : undefined
    return other ? own(other, property) : null
  }
  call(name: string, args: Value[]): Value | undefined {
    const { state } = this
    switch (name) {
      case 'rand':
        return state.rand()
      // How likely something is within a minute, asked of one step.
      case 'chance':
        return state.rand() < 1 - (1 - Math.min(1, Math.max(0, num(args[0])))) ** this.dt
      case 'lever':
        return state.lever(String(args[0]))
      case 'next':
        return state.next(String(args[0]), String(args[1]), this.here)
    }
    const text = String(args[0])
    if (Object.hasOwn(SPACE_FUNCTIONS, name)) return this.about && state.around(this.about, name, text, num(args[1]), args.length > SPACE_FUNCTIONS[name] ? String(args[SPACE_FUNCTIONS[name]]) : null)
    // `count('pump', 'running')`: only those in that state, by the type's own status.
    if (name === 'count' && args.length > 1) return this.pick(state.states(text), text, false, 0, (a, b) => a + b, (n) => n.get(String(args[1])) ?? 0)
    const total = name === 'total'
    const sum = this.pick(state.sums(text), text, total, NONE, both, (s) => s)
    switch (name) {
      case 'count':
        return sum.things
      case 'sum':
      case 'total':
        return sum.sum
      case 'avg':
        return sum.known ? sum.sum / sum.known : 0
      case 'highest':
        return sum.known ? sum.high : 0
      case 'lowest':
        return sum.known ? sum.low : 0
    }
    return undefined
  }
  /** The group a path is asked of from here, or several put together. */
  private pick<T, R>(groups: Groups<T>, path: string, everywhere: boolean, none: R, join: (a: R, b: R) => R, read: (group: T) => R): R {
    const one = (key: string | null) => {
      const group = groups.of.get(key)
      return group === undefined ? none : read(group)
    }
    if (readPath(path).by !== null) return this.about ? one(this.about.id) : none
    if (everywhere) return read(groups.all)
    if (this.here !== null) return one(this.here)
    if (this.within === null) return read(groups.all)
    let out = none
    for (const place of this.within) out = join(out, one(place))
    return out
  }
}
const both = (a: Sum, b: Sum): Sum => ({ things: a.things + b.things, known: a.known + b.known, sum: a.sum + b.sum, high: Math.max(a.high, b.high), low: Math.min(a.low, b.low) })

function own(e: Entity, key: string): Value {
  const value = e.properties[key]
  // Its own keys are never a function; one that every object has (`constructor`) is.
  if (value !== undefined && typeof value !== 'function') return value
  return key === 'id' ? e.id : key === 'moving' ? e.moving : key === 'pace' ? e.pace : key === 'place' ? e.place : null
}

/**
 * Everything a twin knows now, and what its formulas may ask of it. It decides nothing: a feed writes what a backend
 * reports, or the simulation what the model says would happen; whoever shows the twin only reads.
 */
export class TwinState {
  readonly model: TwinModel
  /** Minutes since midnight. */
  clock: number
  readonly entities = new Map<string, Entity>()
  private byType = new Map<string, Entity[]>()
  private motions = new Motions()
  events: TwinEvent[] = []
  private lastEvent = 0
  /** Where chance has got to. */
  seed = 20260419
  /** What has been added up since anything last changed (`touch`), by the path it was asked by. */
  private summed = new Map<string, Groups<Sum>>()
  private counted = new Map<string, Groups<Map<string, number>>>()
  /** Where the things of a type stand, by place and storey, and the state each is in, since anything last changed. */
  private grounds = new Map<string, Map<string, Ground>>()
  private standings = new Map<string, Map<string, string | null>>()
  /** What `next` still has to give of a type in a state, since anything last changed. */
  private waiting = new Map<string, Entity[]>()
  /**
   * The state each thing was in when the feed was last told what has become of it (`tell`); null where that has to be
   * looked up before anything changes.
   */
  stood: Map<string, string> | null = null
  /** How many have come of each of the model's `arrivals`. */
  arrived: Record<string, number> = {}
  /** The assumptions in force; the model's own `now` for one that is not here. */
  levers: Record<string, number> = {}
  /** Real seconds since the view opened, for what only moves to be seen moving; 0 where nobody is looking. */
  seconds = 0
  /** Goes up as things come and go, for whoever keeps a list of them. */
  roster = 0
  onGone: ((entity: Entity) => void) | null = null
  /**
   * Whether it is of real things, told of by a backend. A reading is then unknown until it is reported: the figure the
   * model starts its demo with is nobody's measurement. Holds from the next `reset`.
   */
  measured: boolean
  /** The properties that are reported, where it is known which: of the others the model says all that will be known. Null: any may be. */
  told: ReadonlySet<string> | null = null

  constructor(model: TwinModel, measured = false) {
    this.model = model
    this.measured = measured
    this.clock = model.clock?.start ?? 8 * 60
    this.reset()
  }

  reset() {
    this.entities.clear()
    this.byType.clear()
    this.stood = null
    this.motions.clear()
    this.events = []
    this.lastEvent = 0
    this.arrived = {}
    this.seed = 20260419
    this.clock = this.model.clock?.start ?? 8 * 60
    for (const e of this.model.entities) this.add(this.make(e))
  }

  /**
   * Says that something has changed, so that what formulas add up over many things is added up again when next asked.
   * Everything here that changes a thing says so itself; whoever writes to one directly has to.
   */
  touch() {
    if (this.summed.size) this.summed.clear()
    if (this.counted.size) this.counted.clear()
    if (this.waiting.size) this.waiting.clear()
    if (this.grounds.size) this.grounds.clear()
    if (this.standings.size) this.standings.clear()
  }

  /**
   * The id of a thing of a type that is in a state, or null: one in the same place before any other, and none that has
   * been given already since anything last changed, so that two that ask in one step get two.
   */
  next(type: string, status: string, place: string | null): string | null {
    const key = `${type}:${status}`
    let list = this.waiting.get(key)
    if (!list) this.waiting.set(key, (list = this.ofType(type).filter((e) => this.statusOf(e) === status)))
    const own = list.findIndex((e) => e.place === place)
    return list.splice(Math.max(0, own), 1)[0]?.id ?? null
  }

  /** Adds one of the model's `arrivals`; null where its id is taken. */
  arrive(id: string, e: Omit<EntityModel, 'id'>): Entity | null {
    if (this.entities.has(id)) return null
    const entity = this.make({ ...e, id })
    this.add(entity)
    return entity
  }

  private make(e: EntityModel): Entity {
    const type = this.typeOf(e.type)!
    const [x, z, heading = 0] = e.at ?? [0, 0]
    const properties: Record<string, Value> = {}
    for (const [key, p] of Object.entries(type.properties ?? {})) properties[key] = p.initial ?? null
    Object.assign(properties, e.properties)
    if (this.measured) for (const key of readingsOf(this.model, e.type)) properties[key] = null
    return { id: e.id, type: e.type, place: e.place ?? null, properties, x, y: e.y ?? 0, z, heading, floor: e.floor ?? null, size: e.size ?? null, host: null, spot: 0, there: false, route: e.route ?? null, along: e.along ?? 0, wait: 0, moving: false, pace: 0, at: null }
  }

  private add(entity: Entity) {
    this.entities.set(entity.id, entity)
    let list = this.byType.get(entity.type)
    if (!list) this.byType.set(entity.type, (list = []))
    list.push(entity)
    this.roster++
    this.touch()
  }

  remove(id: string) {
    const entity = this.entities.get(id)
    if (!entity) return
    this.entities.delete(id)
    const list = this.byType.get(entity.type)!
    list.splice(list.indexOf(entity), 1)
    this.stood?.delete(id)
    this.motions.forget(id)
    this.roster++
    this.touch()
    this.onGone?.(entity)
  }

  typeOf(name: string): TypeModel | undefined {
    return Object.hasOwn(this.model.types, name) ? this.model.types[name] : undefined
  }
  ofType(name: string): readonly Entity[] {
    return this.byType.get(name) ?? []
  }

  /**
   * Takes what a backend reports of one thing: what it leaves out stays as it was. One the model does not list is
   * added if the model knows its type, so a fleet may grow. Returns false for one that cannot be shown.
   */
  report(patch: EntityPatch, now: number | null = null): boolean {
    let entity = this.entities.get(patch.id)
    if (!entity) {
      const type = patch.type === undefined ? undefined : this.typeOf(patch.type)
      if (!type) return false
      entity = this.make({ id: patch.id, type: patch.type!, place: this.placeOf(patch.place) })
      this.add(entity)
    }
    const { place, floor } = entity
    if (patch.place !== undefined) entity.place = this.placeOf(patch.place) ?? null
    if (patch.floor !== undefined) entity.floor = patch.floor
    // A storey of the place it has left is none of the one it is in.
    if (entity.floor !== null && !this.floorOf(entity)) entity.floor = null
    // From one place or storey to another there is no way to measure, also where the position comes in a later report.
    if (entity.place !== place || entity.floor !== floor) this.motions.forget(entity.id)
    const known = this.typeOf(entity.type)!.properties ?? {}
    for (const [key, value] of Object.entries(patch.properties ?? {})) {
      if (Object.hasOwn(known, key) && (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean')) entity.properties[key] = value
    }
    if (patch.pose) {
      const { x, z, y, heading } = patch.pose
      if (Number.isFinite(x) && Number.isFinite(z)) {
        const t = patch.at ?? now
        const motion = t === null ? null : this.motions.take(entity.id, patch.pose, t, now ?? t)
        const pace = Number.isFinite(patch.pose.pace) ? patch.pose.pace! : motion?.pace
        if (pace !== undefined) Object.assign(entity, { pace, moving: pace > 0 })
        const way = Number.isFinite(heading) ? heading : motion?.heading
        Object.assign(entity, { x, z, ...(Number.isFinite(y) ? { y } : {}), ...(way === undefined ? {} : { heading: way }) })
      }
    }
    entity.at = patch.at ?? now
    this.touch()
    return true
  }
  /** Has those stand that were moving when last heard of, too long ago to say that they still do. */
  rest(now: number) {
    for (const e of this.entities.values()) {
      if (!e.moving || e.host !== null || !this.motions.quiet(e.id, now)) continue
      Object.assign(e, { moving: false, pace: 0 })
      this.touch()
    }
  }
  private placeOf(id: string | null | undefined) {
    return this.model.places.some((p) => p.id === id) ? (id as string) : undefined
  }

  /** The storey a thing stands on, as the model has it. */
  floorOf({ place, floor }: Pick<Entity, 'place' | 'floor'>) {
    return floor === null ? undefined : this.model.places.find((p) => p.id === place)?.floors?.find((f) => f.id === floor)
  }
  /** Its size: its own, or its type's. */
  sizeOf(entity: Entity): readonly [number, number, number] {
    return entity.size ?? this.typeOf(entity.type)!.size
  }

  /** The shape on the ground a thing has of its own, from its middle; none for the box every other stands in. */
  outlineOf({ id, type }: Pick<Entity, 'id' | 'type'>): Pick<EntityModel, 'outline' | 'holes'> | undefined {
    this.outlines ??= new Map(this.model.entities.filter((e) => e.outline).map((e) => [e.id, e]))
    const e = this.outlines.get(id)
    return e?.type === type ? e : undefined
  }
  private outlines: Map<string, EntityModel> | null = null

  /** Adds what the model lists and is not here, but for those that are gone. */
  relist(gone: readonly string[] = []): Entity[] {
    const missing = this.model.entities.filter((e) => !this.entities.has(e.id) && !gone.includes(e.id)).map((e) => this.make(e))
    for (const entity of missing) this.add(entity)
    return missing
  }

  /** Adds a line to the feed, newest first. */
  log(event: Omit<TwinEvent, 'id' | 'at'>, at = this.clock) {
    this.events.unshift({ id: ++this.lastEvent, at, ...event })
    if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS
  }

  /** Chance, the same every time from the same start. */
  rand() {
    this.seed = (this.seed + 0x6d2b79f5) | 0
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  lever(key: string) {
    return Object.hasOwn(this.levers, key) ? this.levers[key] : (this.model.levers?.find((l) => l.key === key)?.now ?? 0)
  }

  /** The key a thing is grouped under for a path: its place, or what it is tied to. */
  private group(by: string | null, e: Entity) {
    if (by === null) return e.place
    const to = own(e, by)
    return to === null ? null : String(to)
  }
  /** What a path comes to, over all things and by group: added up once, however many formulas ask. */
  sums(path: string): Groups<Sum> {
    let groups = this.summed.get(path)
    if (groups) return groups
    const { type, by, property } = readPath(path)
    groups = { all: { ...NONE }, of: new Map() }
    this.summed.set(path, groups)
    const { all, of } = groups
    for (const e of this.ofType(type)) {
      const key = this.group(by, e)
      let group = of.get(key)
      if (!group) of.set(key, (group = { ...NONE }))
      const value = property === null ? null : own(e, property)
      const n = num(value)
      for (const into of [all, group]) {
        into.things++
        if (value === null) continue
        into.known++
        into.sum += n
        if (n > into.high) into.high = n
        if (n < into.low) into.low = n
      }
    }
    return groups
  }
  /** How many are in each state, over all things and by group. */
  states(path: string): Groups<Map<string, number>> {
    let groups = this.counted.get(path)
    if (groups) return groups
    const { type, by } = readPath(path)
    groups = { all: new Map(), of: new Map() }
    // There before it is filled: a status that asks how many are in it finds none, and no end is not reached.
    this.counted.set(path, groups)
    const { all, of } = groups
    for (const e of this.ofType(type)) {
      const status = this.statusOf(e)
      if (status === null) continue
      const key = this.group(by, e)
      let group = of.get(key)
      if (!group) of.set(key, (group = new Map()))
      for (const into of [all, group]) into.set(status, (into.get(status) ?? 0) + 1)
    }
    return groups
  }
  /** Where the things of a type stand that are known of, by place and storey. */
  private groundsOf(type: string): Map<string, Ground> {
    let grounds = this.grounds.get(type)
    if (grounds) return grounds
    const lists = new Map<string, Entity[]>()
    for (const e of this.ofType(type)) {
      if (!this.known(e)) continue
      const key = whereOf(e)
      const list = lists.get(key)
      if (list) list.push(e)
      else lists.set(key, [e])
    }
    this.grounds.set(type, (grounds = new Map([...lists].map(([key, list]) => [key, new Ground(list.map((e) => this.footprint(e)))]))))
    return grounds
  }
  private footprint(e: Entity) {
    return footprintOf(e.id, e, this.sizeOf(e), this.outlineOf(e))
  }
  /** The state each thing of a type is in. */
  private standingsOf(type: string) {
    let states = this.standings.get(type)
    if (!states) {
      this.standings.set(type, (states = new Map()))
      const found = this.ofType(type).map((e) => [e.id, this.statusOf(e)] as const)
      for (const [id, status] of found) states.set(id, status)
    }
    return states
  }
  /**
   * What stands about a thing, on the same storey of the same place, as the formulas of `SPACE_FUNCTIONS` ask. Itself is
   * never among them, nor for a distance what stands at it or what it stands at: a driver is always near the truck.
   */
  around(about: Entity, what: string, type: string, metres: number, status: string | null): Value {
    const ground = this.groundsOf(type).get(whereOf(about))
    const states = status === null ? null : this.standingsOf(type)
    const other = (id: string) => id !== about.id && (states === null || states.get(id) === status)
    const apart = (id: string) => other(id) && id !== about.host && this.entities.get(id)?.host !== about.id
    const own = ground && this.footprint(about)
    switch (what) {
      case 'near':
        return own ? ground.within(own, metres, apart) : 0
      case 'inside':
        return own ? ground.on(own, other) : 0
      case 'area':
        return own ? ground.under(own, other) : null
      case 'nearest':
        return (own && ground.nearest(own, apart)?.id) ?? null
      default:
        return (own && ground.nearest(own, apart)?.gap) ?? null
    }
  }
  /** Adds up what some formulas are about to ask for, as things stand now. */
  gather(tallies: Iterable<Tally>, whereabouts: Iterable<{ type: string; states: boolean }> = []) {
    for (const { path, states } of tallies) {
      if (states) this.states(path)
      else this.sums(path)
    }
    for (const { type, states } of whereabouts) {
      this.groundsOf(type)
      if (states) this.standingsOf(type)
    }
  }

  /**
   * What a formula sees. Of one thing (`about`): its properties, `id`, `place`, `moving`; `sum('pump.flow')` and the
   * like then take in its own place, and `sum('pump[feeds].flow')` the pumps whose `feeds` names it, wherever they
   * are. Of some places (`within`): those. `total` always takes in everything. `input`: what a command was given.
   */
  scope(about: Entity | null, within?: readonly string[] | null, dt = 0, input?: Readonly<Record<string, Value>>): View {
    return new View(this, about, within, dt, input)
  }

  value(formula: string | number | boolean, about: Entity | null, within?: readonly string[] | null): Value {
    return compile(formula)(this.scope(about, within))
  }

  /**
   * Whether anything is known of a thing. Of one that stays where it is and has no figure left open that somebody may
   * report, such as a marked area, the model says all there is; of any other, only a report tells.
   */
  known(entity: Entity) {
    if (!this.measured || entity.at !== null) return true
    const { speed, stands, silent } = this.typeOf(entity.type)!
    if (speed !== undefined || stands !== undefined || silent !== undefined || entity.route) return false
    for (const key in entity.properties) if (entity.properties[key] === null && (!this.told || this.told.has(key))) return false
    return true
  }
  /** Minutes a thing may go without a report before it counts as silent; 0 where it always may. */
  patience(entity: Entity): number {
    const { silent } = this.typeOf(entity.type) ?? {}
    return silent === undefined ? 0 : typeof silent === 'number' ? silent : Math.max(0, num(this.value(silent, entity)))
  }
  /** Whether a formula has anything to go by, in some places or in all: a sum of what nobody has reported is not 0. */
  answers(formula: string, places: readonly string[] | null) {
    if (!this.measured) return true
    const tallies = talliesOf(formula)
    return !tallies.length || tallies.some(({ type, property, everywhere }) => this.ofType(type).some((e) => this.known(e) && (property === null || e.properties[property] !== null) && (everywhere || !places || (e.place !== null && places.includes(e.place)))))
  }

  /** The name of the state a thing is in, as its type tells them apart; null where it does not, or nothing is known. */
  statusOf(entity: Entity): string | null {
    const status = this.typeOf(entity.type)?.status
    if (!status || !this.known(entity)) return null
    const name = String(this.value(status.value, entity))
    return Object.hasOwn(status.states, name) ? name : null
  }

  /** Whether a command may be given to it now. */
  allows(entity: Entity, command: string): boolean {
    const commands = this.typeOf(entity.type)?.commands ?? {}
    if (!Object.hasOwn(commands, command)) return false
    const { when } = commands[command]
    return when === undefined || truthy(this.value(when, entity))
  }

  capture(): Json {
    return {
      clock: this.clock,
      seed: this.seed,
      lastEvent: this.lastEvent,
      ...(Object.keys(this.arrived).length ? { arrived: { ...this.arrived } } : {}),
      // By number, so that a new one is one change and not a move of all the others.
      events: Object.fromEntries(this.events.map((e) => [e.id, e])) as unknown as Json,
      entities: Object.fromEntries([...this.entities].map(([id, e]) => [id, { ...e, properties: { ...e.properties } }])) as unknown as Json,
    }
  }

  /** Puts a state back; with the one after it, what moves stands `k` of the way towards it. */
  restore(state: Json, after: Json | null = null, k = 0) {
    type Kept = { clock: number; seed: number; lastEvent: number; arrived?: Record<string, number>; events: Record<string, TwinEvent> | TwinEvent[]; entities: Record<string, Entity> }
    const from = state as unknown as Kept
    const to = k > 0 ? (after as unknown as Kept | null) : null
    this.clock = to ? from.clock + (to.clock - from.clock) * k : from.clock
    this.seed = from.seed
    this.lastEvent = from.lastEvent
    this.arrived = { ...from.arrived }
    // Recordings made before events went by number have a list, newest first already.
    this.events = Array.isArray(from.events) ? from.events.slice() : Object.values(from.events).sort((a, b) => b.id - a.id)
    const same = this.entities.size === Object.keys(from.entities).length && Object.keys(from.entities).every((id) => this.entities.has(id))
    if (!same) {
      this.entities.clear()
      this.byType.clear()
      for (const e of Object.values(from.entities)) this.add({ ...BEFORE, ...e, properties: { ...e.properties } })
    }
    for (const [id, was] of Object.entries(from.entities)) {
      const e = this.entities.get(id)!
      Object.assign(e, BEFORE, was, { properties: { ...was.properties } })
      const next = to?.entities[id]
      // From one storey or place to another there is no way between.
      if (!next || next.place !== was.place || (next.floor ?? null) !== (was.floor ?? null)) continue
      e.x += (next.x - was.x) * k
      e.y += (next.y - was.y) * k
      e.z += (next.z - was.z) * k
      e.heading += turnTo(was.heading, next.heading) * k
    }
    this.stood = null
    this.motions.clear()
    this.touch()
  }

  /** Another twin of the same model in the same state, that goes its own way from here. */
  fork(): TwinState {
    const other = new TwinState(this.model, this.measured)
    other.told = this.told
    other.restore(this.capture())
    other.levers = { ...this.levers }
    return other
  }

  /** The same, to try something out on: what has not been reported is taken to be as the model starts it. */
  supposed(): TwinState {
    const other = new TwinState(this.model)
    const started = new Map([...other.entities].map(([id, e]) => [id, e.properties]))
    other.restore(this.capture())
    other.levers = { ...this.levers }
    for (const e of other.entities.values()) {
      const known = this.typeOf(e.type)!.properties ?? {}
      for (const key of Object.keys(known)) e.properties[key] ??= started.get(e.id)?.[key] ?? known[key].initial ?? null
    }
    other.touch()
    return other
  }
}

/** Where two things have to be for either to be near the other: one storey of one place. */
const whereOf = ({ place, floor }: Entity) => `${place ?? ''}\n${floor ?? ''}`

/** The shorter way round from one heading to another, in degrees. */
export function turnTo(from: number, to: number) {
  const d = (((to - from) % 360) + 540) % 360
  return d - 180
}
