import { lastAsked } from '../../app/worker'
import type { Lever, Projector } from '../../domain'
import { t } from '../../i18n'
import type { KpiModel, TwinModel } from '../../twin/model'
import type { Comparison } from '../../twin/scenario'
import { canRun } from '../../twin/simulate'
import { project, type Question } from './project'
import type { Twin } from './twin'
import { figure, say } from './words'

/** Runs averaged where the model leaves something to chance; one is all there is to see otherwise. */
const RUNS = 4

/** Whether anything a model works out is left to chance. */
const chancy = (model: TwinModel) => !!model.arrivals?.length || /\b(rand|chance)\(/.test(JSON.stringify([model.types, model.routes ?? {}]))

/** The KPIs a what-if follows: those the model marks, else all of them. */
const followed = ({ kpis = [] }: TwinModel): KpiModel[] => (kpis.some((k) => k.project) ? kpis.filter((k) => k.project) : kpis)

const inWorker = lastAsked<Question, Comparison>(() => new Worker(new URL('./projection.worker.ts', import.meta.url), { type: 'module' }))
/** Where there are no workers (a test, a program without a page) nobody is kept waiting by working it out at once. */
const ask = async (question: Question) => (typeof Worker === 'undefined' ? project(question) : inWorker(question))

/** What-if for a model that says what would happen and what can be assumed; undefined for any other. */
export function projectorOf(twin: Twin): Projector | undefined {
  const { model } = twin
  const levers = model.levers ?? []
  const figures = followed(model)
  if (!canRun(model) || !levers.length || !figures.length) return undefined
  const runs = chancy(model) ? RUNS : 1
  return {
    horizons: model.horizons ?? [60, 240, 480],
    // The same for every place: an assumption is about the world, not about where one looks.
    levers: (): Lever[] =>
      levers.map((l) => ({
        key: l.key,
        label: () => say(twin, l.label),
        unit: (n) => figure(n, Number.isInteger(l.step) ? 0 : (String(l.step).split('.')[1]?.length ?? 1), l.unit && say(twin, l.unit)),
        min: l.min,
        max: l.max,
        step: l.step,
        now: twin.state.lever(l.key),
      })),
    async run({ site, minutes, levers: changed }) {
      // Of one place, what it has a part in; of the whole where that is nothing.
      const own = site === null ? [] : figures.filter((k) => twin.placesWith(k).includes(site))
      const shown = own.length ? own : figures
      const from = twin.state.supposed()
      const answer = await ask({ model, state: from.capture(), levers: from.levers, changed, figures: shown.map((k) => k.key), places: own.length ? [site!] : null, minutes, runs })
      return {
        minutes: answer.minutes,
        runs: answer.runs,
        series: shown.map((k) => {
          const scale = k.percent ? 100 : 1
          return {
            key: k.key,
            label: say(twin, k.label),
            format: k.percent || k.unit === '%' ? 'percent' : k.decimals ? 'decimal' : 'integer',
            unit: k.percent || k.unit === '%' ? undefined : k.unit && say(twin, k.unit),
            better: k.better,
            baseline: answer.baseline[k.key].map((n) => n * scale),
            scenario: answer.scenario[k.key].map((n) => n * scale),
          }
        }),
      }
    },
    basis: () =>
      twin.live
        ? t('Run forward from the state reported now by the formulas in this model’s file, which stand in for what your operation would do. What nobody has reported is taken to be as the model starts it. An estimate, not a forecast from your records.')
        : t('Run forward from this moment by the same formulas that run the demo.'),
  }
}
