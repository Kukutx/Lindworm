import { compile, num, talliesOf, truthy, type Scope, type Value } from './expression'
import { readingsOf, type EntityModel, type TwinModel, type TypeModel } from './model'
import type { EntityPatch } from './protocol'
import type { Json } from './recorder'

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
  route: string | null
  /** Metres along its route, and minutes it still waits where it is. */
  along: number
  wait: number
  /** Whether it was moving when last looked at. */
  moving: boolean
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
  events: TwinEvent[] = []
  private lastEvent = 0
  /** Where chance has got to. */
  seed = 20260419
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

  constructor(model: TwinModel, measured = false) {
    this.model = model
    this.measured = measured
    this.clock = model.clock?.start ?? 8 * 60
    this.reset()
  }

  reset() {
    this.entities.clear()
    this.byType.clear()
    this.events = []
    this.lastEvent = 0
    this.seed = 20260419
    this.clock = this.model.clock?.start ?? 8 * 60
    for (const e of this.model.entities) this.add(this.make(e))
  }

  private make(e: EntityModel): Entity {
    const type = this.typeOf(e.type)!
    const [x, z, heading = 0] = e.at ?? [0, 0]
    const properties: Record<string, Value> = {}
    for (const [key, p] of Object.entries(type.properties ?? {})) properties[key] = p.initial ?? null
    Object.assign(properties, e.properties)
    if (this.measured) for (const key of readingsOf(type)) properties[key] = null
    return { id: e.id, type: e.type, place: e.place ?? null, properties, x, y: e.y ?? 0, z, heading, route: e.route ?? null, along: e.along ?? 0, wait: 0, moving: false, at: null }
  }

  private add(entity: Entity) {
    this.entities.set(entity.id, entity)
    let list = this.byType.get(entity.type)
    if (!list) this.byType.set(entity.type, (list = []))
    list.push(entity)
    this.roster++
  }

  remove(id: string) {
    const entity = this.entities.get(id)
    if (!entity) return
    this.entities.delete(id)
    const list = this.byType.get(entity.type)!
    list.splice(list.indexOf(entity), 1)
    this.roster++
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
    } else if (patch.place !== undefined) entity.place = this.placeOf(patch.place) ?? null
    const known = this.typeOf(entity.type)!.properties ?? {}
    for (const [key, value] of Object.entries(patch.properties ?? {})) {
      if (Object.hasOwn(known, key) && (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean')) entity.properties[key] = value
    }
    if (patch.pose) {
      const { x, z, y, heading } = patch.pose
      if (Number.isFinite(x) && Number.isFinite(z)) Object.assign(entity, { x, z, ...(Number.isFinite(y) ? { y } : {}), ...(Number.isFinite(heading) ? { heading } : {}) })
    }
    entity.at = patch.at ?? now
    return true
  }
  private placeOf(id: string | null | undefined) {
    return this.model.places.some((p) => p.id === id) ? (id as string) : undefined
  }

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

  /**
   * What a formula sees. Of one thing (`about`): its properties, `id`, `type`, `moving`; `sum('pump.flow')` and the
   * like then take in its own place. Of some places (`within`): those. `total` always takes in everything.
   */
  scope(about: Entity | null, within: readonly string[] | null = about?.place ? [about.place] : null, dt = 0): Scope {
    const inside = (e: Entity) => !within || (e.place !== null && within.includes(e.place))
    const gather = (path: string, everywhere = false): { list: Entity[]; property: string } => {
      const [type, property = ''] = path.split('.')
      const all = this.ofType(type)
      return { list: everywhere || !within ? (all as Entity[]) : all.filter(inside), property }
    }
    const own = (e: Entity, key: string): Value => (Object.hasOwn(e.properties, key) ? e.properties[key] : key === 'id' ? e.id : key === 'moving' ? e.moving : key === 'place' ? e.place : null)
    const scope: Scope = {
      name: (name) => (name === 'dt' ? dt : name === 'clock' ? this.clock % 1440 : name === 'seconds' ? this.seconds : about ? own(about, name) : null),
      member: (name, property) => {
        const other = about ? this.entities.get(String(own(about, name))) : undefined
        return other ? own(other, property) : null
      },
      call: (name, args) => {
        switch (name) {
          case 'rand':
            return this.rand()
          // How likely something is within a minute, asked of one step.
          case 'chance':
            return this.rand() < 1 - (1 - Math.min(1, Math.max(0, num(args[0])))) ** dt
          case 'lever':
            return this.lever(String(args[0]))
        }
        const { list, property } = gather(String(args[0]), name === 'total')
        // `count('pump', 'running')`: only those in that state, by the type's own status.
        if (name === 'count') return args.length > 1 ? list.filter((e) => this.statusOf(e) === args[1]).length : list.length
        // What nobody has reported has no part in an average, or would be the lowest of all.
        const values = list.map((e) => own(e, property)).filter((v) => v !== null).map(num)
        switch (name) {
          case 'sum':
          case 'total':
            return values.reduce((a, v) => a + v, 0)
          case 'avg':
            return values.length ? values.reduce((a, v) => a + v, 0) / values.length : 0
          case 'highest':
            return values.length ? Math.max(...values) : 0
          case 'lowest':
            return values.length ? Math.min(...values) : 0
        }
        return undefined
      },
    }
    return scope
  }

  value(formula: string | number | boolean, about: Entity | null, within?: readonly string[] | null): Value {
    return compile(formula)(this.scope(about, within))
  }

  /** Whether anything is known of a thing beyond what the model says of it. */
  known(entity: Entity) {
    return !this.measured || entity.at !== null
  }
  /** Whether a formula has anything to go by, in some places or in all: a sum of what nobody has reported is not 0. */
  answers(formula: string, places: readonly string[] | null) {
    if (!this.measured) return true
    const tallies = talliesOf(formula)
    return !tallies.length || tallies.some(({ type, property, everywhere }) => this.ofType(type).some((e) => e.at !== null && (property === null || e.properties[property] !== null) && (everywhere || !places || (e.place !== null && places.includes(e.place)))))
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
      events: this.events.slice() as unknown as Json,
      entities: Object.fromEntries([...this.entities].map(([id, e]) => [id, { ...e, properties: { ...e.properties } }])) as unknown as Json,
    }
  }

  /** Puts a state back; with the one after it, what moves stands `k` of the way towards it. */
  restore(state: Json, after: Json | null = null, k = 0) {
    type Kept = { clock: number; seed: number; lastEvent: number; events: TwinEvent[]; entities: Record<string, Entity> }
    const from = state as unknown as Kept
    const to = k > 0 ? (after as unknown as Kept | null) : null
    this.clock = to ? from.clock + (to.clock - from.clock) * k : from.clock
    this.seed = from.seed
    this.lastEvent = from.lastEvent
    this.events = from.events.slice()
    const same = this.entities.size === Object.keys(from.entities).length && Object.keys(from.entities).every((id) => this.entities.has(id))
    if (!same) {
      this.entities.clear()
      this.byType.clear()
      for (const e of Object.values(from.entities)) this.add({ ...e, properties: { ...e.properties } })
    }
    for (const [id, was] of Object.entries(from.entities)) {
      const e = this.entities.get(id)!
      Object.assign(e, was, { properties: { ...was.properties } })
      const next = to?.entities[id]
      if (!next) continue
      e.x += (next.x - was.x) * k
      e.y += (next.y - was.y) * k
      e.z += (next.z - was.z) * k
      e.heading += turnTo(was.heading, next.heading) * k
    }
  }

  /** Another twin of the same model in the same state, that goes its own way from here. */
  fork(): TwinState {
    const other = new TwinState(this.model, this.measured)
    other.restore(this.capture())
    other.levers = { ...this.levers }
    return other
  }

  /** The same, to try something out on: what has not been reported is taken to be as the model starts it. */
  supposed(): TwinState {
    const other = new TwinState(this.model)
    const own = new Map([...other.entities].map(([id, e]) => [id, e.properties]))
    other.restore(this.capture())
    other.levers = { ...this.levers }
    for (const e of other.entities.values()) {
      const known = this.typeOf(e.type)!.properties ?? {}
      for (const key of Object.keys(known)) e.properties[key] ??= own.get(e.id)?.[key] ?? known[key].initial ?? null
    }
    return other
  }
}

/** The shorter way round from one heading to another, in degrees. */
export function turnTo(from: number, to: number) {
  const d = (((to - from) % 360) + 540) % 360
  return d - 180
}
