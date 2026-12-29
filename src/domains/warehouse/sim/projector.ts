import { config } from '../../../app/config'
import type { Outlook, ProjectionResult, Projector } from '../../../domain'
import { t } from '../../../i18n'
import { siteSettings } from '../setUp'
import { leversOf } from './project'
import type { Answered, Asked } from './projection.worker'
import { capture } from './recording'
import { world } from './world'

/** What each lever and figure is called; what they do is in `project.ts`. */
const LEVERS: Record<string, { label(): string; unit?(value: number): string }> = {
  arrivals: { label: () => t('Truck arrivals'), unit: (n) => t('{n}% of now', { n }) },
  handling: { label: () => t('Handling speed'), unit: (n) => t('{n}% of now', { n }) },
  forklifts: { label: () => t('Forklifts in service') },
  bays: { label: () => t('Bays open') },
}
const FIGURES: Record<string, { label(): string; unit?(): string }> = {
  moved: { label: () => t('Pallets moved') },
  served: { label: () => t('Trucks served') },
  bays: { label: () => t('Bays in use on average') },
  stock: { label: () => t('Stock on hand') },
  battery: { label: () => t('Lowest battery') },
}

let worker: Worker | null = null
let asked = 0

function ask(message: Omit<Asked, 'id'>): Promise<Answered & { answer: unknown }> {
  // A new question makes the one under way pointless: its worker stops where it is.
  if (worker && asked) worker.terminate()
  const mine = (worker = new Worker(new URL('./projection.worker.ts', import.meta.url), { type: 'module' }))
  const id = ++asked
  return new Promise((resolve, reject) => {
    mine.onmessage = ({ data }: MessageEvent<Answered>) => {
      mine.terminate()
      if (worker === mine) worker = null
      if ('error' in data) reject(new Error(data.error))
      else resolve(data as never)
    }
    mine.onerror = (e) => {
      mine.terminate()
      reject(new Error(e.message || 'the worker could not start'))
    }
    mine.postMessage({ id, ...message } satisfies Asked)
  })
}

export const projector: Projector = {
  horizons: [60, 120, 240],
  levers: (site) => leversOf(site).map((l) => ({ ...l, ...LEVERS[l.key] })),
  async run(request) {
    const { answer } = (await ask({ settings: siteSettings(config), frame: capture(), authority: world.authority, request })) as { answer: Omit<ProjectionResult, 'series'> & { series: Outlook[] } }
    return { ...answer, series: answer.series.map((s) => ({ ...s, label: FIGURES[s.key].label(), unit: FIGURES[s.key].unit?.() })) }
  },
  basis: () =>
    world.authority === 'remote'
      ? t('Run forward from the state reported now by the built-in simulation, which stands in for what your operation would do. An estimate, not a forecast from your records.')
      : t('Run forward from this moment by the same simulation that runs the demo.'),
}
