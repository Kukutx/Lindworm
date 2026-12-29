import { num } from '../../twin/expression'
import type { TwinModel } from '../../twin/model'
import type { Json } from '../../twin/recorder'
import { compare, type Comparison } from '../../twin/scenario'
import { advance } from '../../twin/simulate'
import { TwinState } from '../../twin/state'

/** A what-if for a model, as plain data, so that a worker can be asked it (`projection.worker.ts`). */
export interface Question {
  model: TwinModel
  /** The twin to start from (`TwinState.capture`), and its assumptions as they stand and as changed. */
  state: Json
  levers: Record<string, number>
  changed: Record<string, number>
  /** The keys of the KPIs to follow, and the places they are read in; null for all. */
  figures: string[]
  places: string[] | null
  minutes: number
  runs: number
}

export function project({ model, state, levers, changed, figures, places, minutes, runs }: Question): Comparison {
  const from = new TwinState(model)
  from.restore(state)
  from.levers = levers
  const shown = (model.kpis ?? []).filter((k) => figures.includes(k.key))
  return compare({
    minutes,
    runs,
    start(withChanges, luck) {
      const world = from.fork()
      world.seed += luck * 7919
      if (withChanges) Object.assign(world.levers, changed)
      return {
        step: (by) => advance(world, by),
        read: () => Object.fromEntries(shown.map((k) => [k.key, num(world.value(k.value, null, places))])),
      }
    },
  })
}
