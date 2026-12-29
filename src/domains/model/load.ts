import { CONFIG_TIMEOUT_MS, readConfigFile, siteLabels, type AppConfig } from '../../app/config'
import { readModel, type TwinModel } from '../../twin/model'

/** The models this build comes with, each fetched only when it is the one shown. */
export const MODELS: Record<string, () => Promise<{ default: unknown }>> = {
  factory: () => import('./models/factory.json'),
  microgrid: () => import('./models/microgrid.json'),
  hospital: () => import('./models/hospital.json'),
  city: () => import('./models/city.json'),
}
export const isModel = (name: unknown): name is string => typeof name === 'string' && Object.hasOwn(MODELS, name)

/** A model that cannot be shown, with everything that is wrong with it. */
export class ModelError extends Error {
  readonly problems: readonly string[]
  constructor(which: string, problems: readonly string[]) {
    super(`the model ${which} cannot be used:\n  ${problems.join('\n  ')}`)
    this.name = 'ModelError'
    this.problems = problems
  }
}

/** A deployment's own names for a model's places, and without those it has switched off and what stands in them. */
export function fitted(model: TwinModel, sites: AppConfig['sites']): TwinModel {
  const off = new Set(Object.keys(sites).filter((id) => sites[id]?.enabled === false))
  const places = model.places.filter((p) => !off.has(p.id))
  // All of them switched off is a mistake, and nothing would be left to look at.
  if (!places.length) {
    console.error('[lindworm] every site is switched off; showing them all')
    return model
  }
  const labels = new Map(siteLabels(sites, places.map((p) => p.id)))
  const here = (place: string | undefined) => place === undefined || !off.has(place)
  return {
    ...model,
    places: places.map((p) => ({ ...p, ...labels.get(p.id) })),
    entities: model.entities.filter((e) => here(e.place)),
    routes: model.routes && Object.fromEntries(Object.entries(model.routes).filter(([, r]) => here(r.place))),
    flows: model.flows?.filter((f) => here(f.place)),
    ...(off.size && places.length < model.places.length ? { off: { places: [...off], entities: model.entities.filter((e) => !here(e.place)) } } : {}),
  }
}

/** The model the settings name: one of the build's own, the address of a file, or the model itself in the settings. */
export async function findModel({ model, sites }: Pick<AppConfig, 'model' | 'sites'>): Promise<TwinModel> {
  const which = typeof model === 'object' ? 'in the settings' : `"${model ?? ''}"`
  let source: unknown = model
  // What the model draws with is looked for beside it.
  let base = globalThis.document?.baseURI
  if (isModel(model)) source = (await MODELS[model]()).default
  else if (typeof model === 'string') {
    base = new URL(model, document.baseURI).href
    const read = await readConfigFile(base, fetch, CONFIG_TIMEOUT_MS)
    if (read.state !== 'loaded') throw new ModelError(which, [read.state === 'none' ? 'there is no such file, and this build has no model of that name' : read.reason])
    source = read.file
  } else if (!model) throw new ModelError(which, ['the settings name no model'])
  const { model: found, problems } = readModel(source)
  if (!found) throw new ModelError(which, problems)
  const shown = fitted(found, sites)
  const { filesOf, loadMeshes } = await import('./scene/meshes')
  if (filesOf(shown).length) await loadMeshes(shown, base)
  return shown
}
