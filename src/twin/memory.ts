import { talliesOf } from './expression'
import { Series, type Reading } from './forecast'
import type { KpiModel, TwinModel } from './model'
import type { TwinSnapshot } from './protocol'
import type { Json } from './recorder'
import { Watch, type Finding } from './rules'
import { paramsOf } from './simulate'
import type { Entity, TwinState } from './state'

/** Most readings kept of one figure. */
const READINGS = 600
/** Most figures of single things that are kept: past it a chart costs more than it tells. */
const CHARTED = 2000

const TONE = { critical: 'red', warning: 'amber', info: 'blue' } as const

export const kpiKey = (key: string, place: string | null) => `kpi:${key}@${place ?? '*'}`

/**
 * What is watched and remembered of a twin beside its state: the findings of its rules, and the readings its charts
 * and trends are drawn from. The view keeps one of the twin it shows, and a gateway one of the twin it serves, so that
 * a recording from either says the same.
 */
export class Memory {
  readonly series: Series
  findings: readonly Finding[] = []
  private readonly model: TwinModel
  private readonly watch: Watch
  private readonly charted: { type: string; key: string }[]
  /** Clock minutes between two looks at the rules. */
  pace: number
  /** Whether what is found is written in the feed (`RuleModel.say`): not by a view that follows a gateway, which does it. */
  tells = true
  private taken = -Infinity
  private looked = -Infinity

  /** `reach`: how many minutes back its readings go. */
  constructor(model: TwinModel, reach: number, pace = 0.25) {
    this.model = model
    this.pace = pace
    this.watch = new Watch(model)
    this.series = new Series(reach, Math.max(0.25, reach / READINGS))
    this.charted = Object.entries(model.types).flatMap(([type, { properties = {} }]) => Object.entries(properties).flatMap(([key, p]) => (p.chart || p.forecast ? [{ type, key }] : [])))
  }

  /**
   * The places a KPI says something of: where something stands that it adds up. One that is always of the whole
   * (`total`) has none, and would show the same figure under each name.
   */
  placesWith(kpi: KpiModel, state: TwinState): string[] {
    const own = talliesOf(kpi.value).filter((t) => !t.everywhere)
    return this.model.places.filter((p) => own.some(({ type }) => state.ofType(type).some((e) => e.place === p.id))).map((p) => p.id)
  }

  /** Run after each step; the readings are taken once every few minutes of the clock. */
  observe(state: TwinState) {
    const { series, model } = this
    const at = state.clock
    if (Math.abs(at - this.looked) >= this.pace) {
      this.look(state)
      for (const { rule, entity } of this.tells ? this.watch.fresh : [])
        if (rule.say) state.log({ text: rule.say, type: entity.type, entity: entity.id, tone: TONE[rule.severity], params: paramsOf(state, entity, rule.say) })
    }
    if (at - this.taken >= 0 && at - this.taken < series.every) return
    this.taken = at
    for (const kpi of model.kpis ?? []) {
      for (const place of [null, ...this.placesWith(kpi, state)]) {
        if (!state.answers(kpi.value, place === null ? null : [place])) continue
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
  /** What a gateway's own watch had seen, and for how long, by the clock of this state. */
  adopt(watch: NonNullable<TwinSnapshot['watch']>, state: TwinState) {
    this.watch.write(Object.fromEntries(Object.entries(watch).map(([id, { minutes, told }]) => [id, { since: state.clock - minutes, told }])))
    this.look(state)
  }
  /** The same, to be handed on. */
  watched(state: TwinState): NonNullable<TwinSnapshot['watch']> {
    return Object.fromEntries(Object.entries(this.watch.read()).map(([id, { since, told }]) => [id, { minutes: Math.max(0, state.clock - since), told }]))
  }
  private look(state: TwinState) {
    this.looked = state.clock
    this.findings = this.watch.look(state)
  }

  /** A moment of the twin, with what its rules had found by then. */
  capture(state: TwinState): Json {
    return { state: state.capture(), watch: this.watch.read() as unknown as Json }
  }
  restore(state: TwinState, frame: Json, next: Json | null, k: number) {
    const { state: was, watch } = frame as unknown as { state: Json; watch: ReturnType<Watch['read']> }
    state.restore(was, next && (next as unknown as { state: Json }).state, k)
    this.watch.write(watch)
    this.look(state)
  }
  /** Whether a frame is of this model: things of the types it knows, in the places it has. */
  fits(frame: Json): boolean {
    const { state, watch } = (frame ?? {}) as { state?: { clock?: unknown; events?: unknown; entities?: Record<string, Partial<Entity>> }; watch?: unknown }
    if (!state || typeof state.clock !== 'number' || typeof state.events !== 'object' || !state.events || typeof state.entities !== 'object' || !state.entities || typeof watch !== 'object' || !watch) return false
    const { types, places } = this.model
    return Object.values(state.entities).every((e) => typeof e?.type === 'string' && Object.hasOwn(types, e.type) && typeof e.properties === 'object' && (e.place === null || places.some((p) => p.id === e.place)))
  }

  /** The readings, as a recording's file has them. */
  readonly past = {
    read: (): Json => this.series.read() as unknown as Json,
    write: (past: Json) => {
      const lists = typeof past === 'object' && past && !Array.isArray(past) ? Object.entries(past) : []
      const sound = lists.filter(([, list]) => Array.isArray(list) && list.every((r) => typeof r === 'object' && r !== null && !Array.isArray(r) && typeof r.at === 'number' && typeof r.value === 'number'))
      this.series.write(Object.fromEntries(sound) as unknown as Record<string, Reading[]>)
    },
  }
}
