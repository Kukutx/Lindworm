import type { CommandAnswer, Json } from '../../domain'
import { follow, type Feed, type Link } from '../../twin/follow'
import { Series } from '../../twin/forecast'
import { addsUp, compile, type Value } from '../../twin/expression'
import type { KpiModel, TwinModel } from '../../twin/model'
import type { EntityPatch, TwinCommand, TwinMessage, TwinSnapshot } from '../../twin/protocol'
import { Watch, type Finding } from '../../twin/rules'
import { advance, carryOut, prime } from '../../twin/simulate'
import { TwinState, turnTo, type Entity } from '../../twin/state'

export type TwinFeed = Feed<TwinSnapshot, TwinMessage, TwinCommand>

/** How long a replay reaches back, in real seconds at normal speed (`store/replay.ts`): what a chart can show then. */
const REACH_S = 1800
/** Most readings kept of one figure. */
const READINGS = 600
/** Most figures of single things that are kept: past it a chart costs more than it tells. */
const CHARTED = 2000

/** Where something reported is drawn on its way from the last place to the next. */
interface Glide {
  from: Pick<Entity, 'x' | 'y' | 'z' | 'heading'>
  to: Pick<Entity, 'x' | 'y' | 'z' | 'heading'>
  /** Seconds since the report, and seconds the way takes: about as long as the one before it was apart. */
  t: number
  over: number
}
const GLIDE_S = { least: 0.25, most: 6 }

/**
 * A modelled twin as the view runs it: its state, who moves that on (the model's own simulation or a backend), and
 * what is kept of it (readings, findings). The panels and the scene read it; only this writes.
 */
export class Twin {
  readonly model: TwinModel
  readonly state: TwinState
  /** World position of the middle of each place's floor. */
  readonly origins: ReadonlyMap<string, readonly [number, number]>
  /** Minutes of the demo that pass in a real second. */
  readonly rate: number
  link: 'demo' | 'connecting' | 'live' | 'offline' = 'demo'
  findings: readonly Finding[] = []
  readonly series: Series
  private readonly watch: Watch
  private readonly charted: { type: string; key: string }[]
  private feed: TwinFeed | null = null
  private following: Link | null = null
  private glides = new Map<string, Glide>()
  /** When each thing's position was last told, by the real clock in seconds. */
  private told = new Map<string, number>()
  private elapsed = 0
  private synced = false
  /** Since when the backend has been heard, in ms: a thing not spoken of since then has been silent as long. */
  private heardSince = 0

  constructor(model: TwinModel) {
    this.model = model
    this.state = new TwinState(model)
    this.origins = new Map(model.places.map((p) => [p.id, p.origin]))
    this.rate = model.clock?.rate ?? 1
    this.watch = new Watch(model)
    const reach = Math.max(120, REACH_S * this.rate)
    this.series = new Series(reach, Math.max(0.25, reach / READINGS))
    this.charted = Object.entries(model.types).flatMap(([type, { properties = {} }]) => Object.entries(properties).flatMap(([key, p]) => (p.chart || p.forecast ? [{ type, key }] : [])))
    prime(this.state)
  }

  get live() {
    return this.feed !== null
  }

  /** The demo runs by the model's own rules; with a feed, a backend decides and this only follows. */
  start(feed: TwinFeed | null) {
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
    if (!this.feed) return advance(this.state, dt * this.rate)
    this.elapsed += dt
    // Between two words of the backend its clock goes on at the pace of the real one.
    if (this.link === 'live') this.state.clock += dt / 60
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
        entity.moving = k < 1 && Math.hypot(to.x - from.x, to.z - from.z) > 0.05
        if (k < 1) continue
      }
      this.glides.delete(id)
    }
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
    const named = new Set<string>()
    for (const patch of snapshot.entities) if (state.report(patch, now)) named.add(patch.id)
    // What the model lists stays even where the backend says nothing of it; what only a backend knew of goes with it.
    const listed = new Set(this.model.entities.map((e) => e.id))
    for (const id of [...state.entities.keys()]) if (!named.has(id) && !listed.has(id)) state.remove(id)
    state.events = []
    for (const e of [...snapshot.events].reverse()) this.tell(e)
  }

  private hear(message: TwinMessage) {
    switch (message.type) {
      case 'entity':
        return this.move(message.entity)
      case 'gone':
        this.glides.delete(message.id)
        return this.state.remove(message.id)
      case 'event':
        return this.tell(message.event)
      case 'clock':
        return this.setClock(message.clock)
    }
  }

  private tell({ at, text, tone = 'blue', entity }: { at?: number; text: string; tone?: 'green' | 'blue' | 'amber' | 'red'; entity?: string }) {
    const about = entity === undefined ? undefined : this.state.entities.get(entity)
    this.state.log({ text: String(text), tone, type: about?.type ?? null, entity: about?.id ?? null }, at ?? this.state.clock)
  }

  /** A report: its figures at once, its position by a way that takes about as long as reports are apart. */
  private move(patch: EntityPatch) {
    const known = this.state.entities.get(patch.id)
    const { pose, ...rest } = patch
    if (!known || !pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return void this.state.report(patch, Date.now())
    this.state.report(rest, Date.now())
    const from = { x: known.x, y: known.y, z: known.z, heading: known.heading }
    const to = { x: pose.x, z: pose.z, y: Number.isFinite(pose.y) ? pose.y! : known.y, heading: Number.isFinite(pose.heading) ? pose.heading! : facing(from, pose) }
    const since = this.elapsed - (this.told.get(patch.id) ?? -Infinity)
    this.told.set(patch.id, this.elapsed)
    this.glides.set(patch.id, { from, to, t: 0, over: Math.min(GLIDE_S.most, Math.max(GLIDE_S.least, since)) })
  }

  /** Milliseconds since something was last reported; null where it never was. */
  sinceReport(entity: Entity): number | null {
    return entity.at === null ? null : Date.now() - entity.at
  }

  /** Minutes a thing has not been heard of, where that is longer than its type may be silent; null otherwise. */
  silentFor(entity: Entity): number | null {
    const { silent } = this.model.types[entity.type]
    if (!silent || this.link !== 'live') return null
    const minutes = (Date.now() - Math.max(entity.at ?? 0, this.heardSince)) / 60_000
    return minutes > silent ? minutes : null
  }

  /**
   * The places a KPI says something of: where something stands that it adds up. One that is always of the whole
   * (`total`) has none, and would show the same figure under each name.
   */
  placesWith(kpi: KpiModel): string[] {
    const types = addsUp(kpi.value)
    const { state } = this
    return this.model.places.filter((p) => types.some((type) => state.ofType(type).some((e) => e.place === p.id))).map((p) => p.id)
  }

  /** What is watched and remembered. Run after each step; most of it once every few minutes of the clock. */
  observe() {
    this.look()
    const { state, series, model } = this
    const at = state.clock
    if (at - this.taken < 0 || at - this.taken >= this.series.every) {
      this.taken = at
      for (const kpi of model.kpis ?? []) {
        for (const place of [null, ...this.placesWith(kpi)]) {
          const value = state.value(kpi.value, null, place === null ? null : [place])
          if (typeof value === 'number') series.take(kpiKey(kpi.key, place), at, value)
        }
      }
      let left = CHARTED
      for (const { type, key } of this.charted) {
        for (const e of state.ofType(type)) {
          const value = e.properties[key]
          if (typeof value === 'number' && left-- > 0) series.take(`${e.id}.${key}`, at, value)
        }
      }
    }
  }
  private taken = -Infinity
  private looked = -Infinity

  /** Goes by the model's rules, a few times a second at most. */
  private look() {
    const { clock } = this.state
    if (Math.abs(clock - this.looked) < Math.min(0.25, this.rate / 4)) return
    this.looked = clock
    this.findings = this.watch.look(this.state)
  }

  command(command: unknown): Promise<CommandAnswer> {
    if (!this.feed) return Promise.resolve(carryOut(this.state, command))
    // The change itself comes back on the stream; this only says whether it was accepted.
    return this.feed.send(command as TwinCommand).catch(() => ({ ok: false, reason: 'network' }))
  }

  value(formula: string, about: Entity | null, within?: readonly string[] | null): Value {
    return compile(formula)(this.state.scope(about, within))
  }

  capture(): Json {
    return { state: this.state.capture(), watch: this.watch.read() as unknown as Json }
  }
  restore(frame: Json, next: Json | null, k: number) {
    const { state, watch } = frame as unknown as { state: Json; watch: ReturnType<Watch['read']> }
    this.state.restore(state, next && (next as unknown as { state: Json }).state, k)
    this.watch.write(watch)
    this.findings = this.watch.look(this.state)
    this.looked = this.state.clock
  }
  /** Whether a frame is of this model: things of the types it knows, in the places it has. */
  fits(frame: Json): boolean {
    const { state, watch } = (frame ?? {}) as { state?: { clock?: unknown; events?: unknown; entities?: Record<string, Partial<Entity>> }; watch?: unknown }
    if (!state || typeof state.clock !== 'number' || !Array.isArray(state.events) || typeof state.entities !== 'object' || !state.entities || typeof watch !== 'object' || !watch) return false
    return Object.values(state.entities).every((e) => typeof e?.type === 'string' && !!this.state.typeOf(e.type) && typeof e.properties === 'object' && (e.place === null || this.model.places.some((p) => p.id === e.place)))
  }
  readonly past = {
    read: (): Json => this.series.read() as unknown as Json,
    write: (past: Json) => {
      const lists = typeof past === 'object' && past && !Array.isArray(past) ? Object.entries(past) : []
      const sound = lists.filter(([, list]) => Array.isArray(list) && list.every((r) => typeof r === 'object' && r !== null && !Array.isArray(r) && typeof r.at === 'number' && typeof r.value === 'number'))
      this.series.write(Object.fromEntries(sound) as unknown as Record<string, { at: number; value: number }[]>)
    },
  }
}

export const kpiKey = (key: string, place: string | null) => `kpi:${key}@${place ?? '*'}`

/** The way something faces that went from one place to another; as it was, where it hardly moved. */
function facing(from: { x: number; z: number; heading: number }, to: { x: number; z: number }) {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  return Math.hypot(dx, dz) > 0.2 ? (Math.atan2(dx, dz) * 180) / Math.PI : from.heading
}
