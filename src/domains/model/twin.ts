import { clockAt } from '../../twin/sun'
import type { CommandAnswer } from '../../domain'
import { follow, type Feed, type Link } from '../../twin/follow'
import type { Value } from '../../twin/expression'
import { Memory } from '../../twin/memory'
import { hostOf, settle } from '../../twin/hosts'
import type { KpiModel, TwinModel } from '../../twin/model'
import type { EntityPatch, TwinCommand, TwinEventReport, TwinMessage, TwinSnapshot } from '../../twin/protocol'
import { advance, canRun, carryOut, prime } from '../../twin/simulate'
import type { Relief } from '../../twin/relief'
import { TwinState, turnTo, type Entity } from '../../twin/state'
import type { Usual } from '../../twin/usual'

export type TwinFeed = Feed<TwinSnapshot, TwinMessage, TwinCommand>

/** How long a replay reaches back, in real seconds at normal speed (`store/replay.ts`): what a chart can show then. */
const REACH_S = 1800
/** Where something reported is drawn on its way from the last place to the next. */
interface Glide {
  from: Pick<Entity, 'x' | 'y' | 'z' | 'heading'>
  to: Pick<Entity, 'x' | 'y' | 'z' | 'heading'>
  /** Seconds since the report, and seconds the way takes: about as long as the one before it was apart. */
  t: number
  over: number
  /** Whether the backend says how fast it goes; it moves while it is on its way here where it does not. */
  told: boolean
}
const GLIDE_S = { least: 0.25, most: 6 }

/** Minutes since midnight where a model is; where the reader is, for one that does not say. */
export function clockOf({ geo }: TwinModel): number {
  const now = Date.now()
  const here = new Date(now)
  const minutes = geo?.zone ? clockAt(now, geo.zone, geo.at).minutes : here.getHours() * 60 + here.getMinutes()
  return minutes + (now % 60_000) / 60_000
}

/**
 * A modelled twin as the view runs it: its state, who moves that on (the model's own simulation or a backend), and
 * what is kept of it (readings, findings). The panels and the scene read it; only this writes.
 */
export class Twin {
  readonly model: TwinModel
  readonly state: TwinState
  /** World position of the middle of each place's floor. */
  readonly origins: ReadonlyMap<string, readonly [number, number]>
  /** The places that are no more than open ground. */
  readonly open: ReadonlySet<string>
  /** The lie of the land they are on, once it is known; level, without it. */
  land: Relief | null = null
  /** What its figures usually are, once it is known. */
  usual: Usual | null = null
  /** How high each storey lies, by place and storey, for the places that have them. */
  readonly levels: ReadonlyMap<string, ReadonlyMap<string, number>>
  /** Minutes of the demo that pass in a real second. */
  readonly rate: number
  /** Nothing of the model changes by itself or by a command: what it shows is what its file says, at the hour it is there. */
  readonly still: boolean
  link: 'demo' | 'connecting' | 'live' | 'offline' = 'demo'
  readonly memory: Memory
  private feed: TwinFeed | null = null
  private following: Link | null = null
  private glides = new Map<string, Glide>()
  /** When each thing's position was last told, by the real clock in seconds. */
  private told = new Map<string, number>()
  /** What stands in a place that is switched off, as last told: it is shown once it goes to one that is not. */
  private away = new Map<string, EntityPatch>()
  private elapsed = 0
  /** The commands the backend takes from whoever is looking, by type; null where it takes any from anybody. */
  private may: Record<string, string[]> | null = null
  private synced = false
  /** Since when the backend has been heard, in ms: a thing not spoken of since then has been silent as long. */
  private heardSince = 0

  constructor(model: TwinModel) {
    this.model = model
    this.state = new TwinState(model)
    this.origins = new Map(model.places.map((p) => [p.id, p.origin]))
    this.open = new Set(model.places.filter((p) => p.bare).map((p) => p.id))
    this.levels = new Map(model.places.flatMap((p) => (p.floors?.length ? [[p.id, new Map(p.floors.map((f) => [f.id, f.y]))]] : [])))
    this.rate = model.clock?.rate ?? 1
    this.still = !canRun(model) && !Object.values(model.types).some((type) => type.speed || type.stands || type.commands)
    this.memory = new Memory(model, Math.max(120, REACH_S * this.rate), Math.min(0.25, this.rate / 4))
    prime(this.state)
  }

  get live() {
    return this.feed !== null
  }

  /** The demo runs by the model's own rules; with a feed, a backend decides and this only follows. */
  start(feed: TwinFeed | null, told: ReadonlySet<string> | null = null) {
    if (!feed && this.still) {
      this.state.clock = clockOf(this.model)
      return this.observe()
    }
    if (!feed) {
      // A while of it gone by already, so that charts, trends and what depends on time have something to show.
      const lead = Math.min(240, 120 * Math.max(1, this.rate))
      this.state.clock -= lead
      for (let left = lead; left > 1e-6; left -= 2) {
        advance(this.state, Math.min(2, left))
        this.observe()
      }
      return
    }
    this.feed = feed
    // Nothing is known until the backend says it: the figures the model starts its demo with are not shown as readings.
    this.state.measured = true
    // Where it is known what is reported, the rest is as the model says.
    this.state.told = told
    // Its clock goes by at the pace of the real one: a second, not a quarter of a minute, until something is noticed.
    this.memory.pace = 1 / 60
    this.memory.tells = false
    this.state.reset()
    if (told) this.state.clock = clockOf(this.model)
    prime(this.state)
    this.link = 'connecting'
    this.following = follow(feed, {
      snapshot: (snapshot) => this.take(snapshot),
      message: (message) => this.hear(message),
      link: (state) => {
        if (state === 'live' && this.link !== 'live') this.heardSince = Date.now()
        this.link = state
      },
    })
    this.following.start()
  }
  stop() {
    this.following?.stop()
  }
  resync() {
    this.following?.resync()
  }
  hold(on: boolean) {
    this.following?.hold(on)
    if (on) this.glides.clear()
  }

  step(dt: number) {
    this.state.seconds += dt
    this.state.touch()
    if (!this.feed && this.still) return void (this.state.clock = clockOf(this.model))
    if (!this.feed) return advance(this.state, dt * this.rate)
    this.elapsed += dt
    // Public interfaces have no clock of their own: it is the one of the place, whether they answer or not.
    if (this.state.told) this.setClock(clockOf(this.model))
    // Between two words of the backend its clock goes on at the pace of the real one.
    else if (this.link === 'live') this.state.clock += dt / 60
    for (const [id, glide] of this.glides) {
      const entity = this.state.entities.get(id)
      if (entity) {
        glide.t += dt
        const k = Math.min(1, glide.t / glide.over)
        const { from, to } = glide
        entity.x = from.x + (to.x - from.x) * k
        entity.y = from.y + (to.y - from.y) * k
        entity.z = from.z + (to.z - from.z) * k
        entity.heading = from.heading + turnTo(from.heading, to.heading) * k
        if (!glide.told) {
          const way = Math.hypot(to.x - from.x, to.z - from.z)
          entity.moving = k < 1 && way > 0.05
          entity.pace = entity.moving ? (way / glide.over) * 60 : 0
        }
        if (k < 1) continue
      }
      this.glides.delete(id)
    }
    settle(this.state, dt / 60)
  }

  /** Whether to offer a command for a thing: it may be given now, and by whoever is looking. */
  offers(entity: Entity, command: string): boolean {
    return this.state.allows(entity, command) && (!this.may || !!this.may[entity.type]?.includes(command))
  }

  private setClock(clock: number) {
    if (!Number.isFinite(clock)) return
    // A backend's clock starts again at midnight; the twin's goes on, so that yesterday stays before today.
    const days = Math.round((this.state.clock - clock) / 1440)
    this.state.clock = clock + days * 1440
  }

  private take(snapshot: TwinSnapshot) {
    const { state } = this
    this.glides.clear()
    const now = Date.now()
    if (this.synced) this.setClock(snapshot.clock)
    else state.clock = snapshot.clock
    this.synced = true
    this.away = new Map(this.model.off?.entities.map(({ id, type, place }) => [id, { id, type, place }]))
    const named = new Set<string>()
    for (const patch of snapshot.entities) {
      const shown = this.here(patch)
      if (!shown || !state.report(shown, now)) continue
      named.add(patch.id)
      // Where nobody says how fast it goes, the way from here to the next report will.
      if (shown.pose?.pace === undefined) Object.assign(state.entities.get(patch.id)!, { moving: false, pace: 0 })
    }
    // What the model lists stays where the backend says nothing of it, unless it says that it is gone; what only a
    // backend knew of goes with it.
    const gone = snapshot.gone ?? []
    const listed = new Set(this.model.entities.map((e) => e.id).filter((id) => !gone.includes(id)))
    for (const id of [...state.entities.keys()]) if (!named.has(id) && !listed.has(id)) state.remove(id)
    prime(state, state.relist([...gone, ...this.away.keys()]))
    state.events = []
    for (const e of [...snapshot.events].reverse()) this.tell(e)
    if (snapshot.watch) this.memory.adopt(snapshot.watch, state)
    this.may = snapshot.may ?? null
  }

  private hear(message: TwinMessage) {
    switch (message.type) {
      case 'entity': {
        const shown = this.here(message.entity)
        return void (shown && this.move(shown))
      }
      case 'gone':
        this.glides.delete(message.id)
        this.away.delete(message.id)
        return this.state.remove(message.id)
      case 'event':
        return this.tell(message.event)
      case 'clock':
        return this.setClock(message.clock)
    }
  }

  /** A report as this view takes it: null for what stands in a place that is switched off here. */
  private here(patch: EntityPatch): EntityPatch | null {
    const { off } = this.model
    if (!off) return patch
    const { id } = patch
    const known = this.state.entities.get(id)
    const was = this.away.get(id) ?? (known && { id, type: known.type, place: known.place, floor: known.floor, properties: known.properties, pose: { x: known.x, y: known.y, z: known.z, heading: known.heading } })
    const all: EntityPatch = { ...was, ...patch, properties: { ...was?.properties, ...patch.properties } }
    if (all.place && off.places.includes(all.place)) {
      this.away.set(id, all)
      this.glides.delete(id)
      if (known) this.state.remove(id)
      return null
    }
    // Back from where it was not shown, it is told of whole.
    return this.away.delete(id) ? all : patch
  }

  private tell({ at, text, tone = 'blue', entity, params }: TwinEventReport) {
    if (entity !== undefined && this.away.has(entity)) return
    const about = entity === undefined ? undefined : this.state.entities.get(entity)
    this.state.log({ text: String(text), tone, type: about?.type ?? null, entity: about?.id ?? null, ...(params ? { params } : {}) }, at ?? this.state.clock)
  }

  /** A report: its figures at once, its position by a way that takes about as long as reports are apart. */
  private move(patch: EntityPatch) {
    const known = this.state.entities.get(patch.id)
    const { pose, ...rest } = patch
    if (!known || !pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return void this.state.report(patch, Date.now())
    this.state.report(rest, Date.now())
    // What stands at another is where that is, whatever position is given of it.
    if (hostOf(this.state, known)) return void this.glides.delete(patch.id)
    const from = { x: known.x, y: known.y, z: known.z, heading: known.heading }
    const to = { x: pose.x, z: pose.z, y: Number.isFinite(pose.y) ? pose.y! : known.y, heading: Number.isFinite(pose.heading) ? pose.heading! : facing(from, pose) }
    const since = this.elapsed - (this.told.get(patch.id) ?? -Infinity)
    this.told.set(patch.id, this.elapsed)
    const told = Number.isFinite(pose.pace)
    if (told) Object.assign(known, { pace: pose.pace, moving: pose.pace! > 0 })
    this.glides.set(patch.id, { from, to, t: 0, over: Math.min(GLIDE_S.most, Math.max(GLIDE_S.least, since)), told })
  }

  /** Milliseconds since something was last reported; null where it never was. */
  sinceReport(entity: Entity): number | null {
    return entity.at === null ? null : Date.now() - entity.at
  }

  /** Minutes a thing has not been heard of, where that is longer than its type may be silent; null otherwise. */
  silentFor(entity: Entity): number | null {
    const silent = this.link === 'live' ? this.state.patience(entity) : 0
    if (!silent) return null
    const minutes = (Date.now() - Math.max(entity.at ?? 0, this.heardSince)) / 60_000
    return minutes > silent ? minutes : null
  }

  get findings() {
    return this.memory.findings
  }
  get series() {
    return this.memory.series
  }
  placesWith(kpi: KpiModel) {
    return this.memory.placesWith(kpi, this.state)
  }
  observe() {
    this.memory.observe(this.state)
  }

  command(command: unknown): Promise<CommandAnswer> {
    if (!this.feed) return Promise.resolve(carryOut(this.state, command))
    // The change itself comes back on the stream; this only says whether it was accepted.
    return this.feed.send(command as TwinCommand).catch(() => ({ ok: false, reason: 'network' }))
  }

  value(formula: string, about: Entity | null, within?: readonly string[] | null): Value {
    return this.state.value(formula, about, within)
  }

}

/** The way something faces that went from one place to another; as it was, where it hardly moved. */
function facing(from: { x: number; z: number; heading: number }, to: { x: number; z: number }) {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  return Math.hypot(dx, dz) > 0.2 ? (Math.atan2(dx, dz) * 180) / Math.PI : from.heading
}
