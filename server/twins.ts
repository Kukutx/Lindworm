import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { readModel, type TwinModel } from '../src/twin/model'
import type { TwinSettings } from './twin'

/** The models this build comes with. */
const BUILT_IN: Record<string, () => Promise<{ default: unknown }>> = {
  factory: () => import('../src/domains/model/models/factory.json'),
  microgrid: () => import('../src/domains/model/models/microgrid.json'),
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function readJson(file: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    throw new Error(`there is no file ${file}, and no model of that name (${Object.keys(BUILT_IN).join(', ')})`)
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not JSON: ${(error as Error).message}`)
  }
}

const SETTINGS = ['$schema', 'model', 'connectors', 'mappings', 'simulate', 'commands', 'history']

/** What is wrong with a gateway's settings, each with where. */
export function settingsProblems(s: Record<string, unknown>): string[] {
  const out: string[] = []
  for (const key of Object.keys(s)) if (!SETTINGS.includes(key)) out.push(`${key}: there is no such setting`)
  const url = (where: string, value: unknown) => {
    if (typeof value !== 'string' || !/^https?:$/.test(URL.parse(value)?.protocol ?? '')) out.push(`${where}: expected an http or https address`)
  }
  const mapping = (where: string, value: unknown) => {
    if (!isObject(value) || typeof value.id !== 'string') return void out.push(`${where}: expected a mapping, with the path of the "id" at least`)
    for (const key of Object.keys(value)) if (!['items', 'id', 'prefix', 'type', 'place', 'pose', 'at', 'properties'].includes(key)) out.push(`${where}.${key}: there is no such setting`)
  }
  if (s.connectors !== undefined && !Array.isArray(s.connectors)) out.push('connectors: expected a list')
  else
    for (const [i, c] of ((s.connectors ?? []) as unknown[]).entries()) {
      if (!isObject(c)) out.push(`connectors[${i}]: expected an object`)
      else {
        url(`connectors[${i}].url`, c.url)
        if (c.every !== undefined && !(typeof c.every === 'number' && c.every >= 1)) out.push(`connectors[${i}].every: expected seconds, at least 1`)
        mapping(`connectors[${i}].mapping`, c.mapping)
      }
    }
  if (s.mappings !== undefined && !isObject(s.mappings)) out.push('mappings: expected mappings by name')
  else for (const [name, m] of Object.entries((s.mappings ?? {}) as object)) mapping(`mappings.${name}`, m)
  if (s.commands !== undefined) url('commands.url', isObject(s.commands) ? s.commands.url : undefined)
  if (s.simulate !== undefined && typeof s.simulate !== 'boolean') out.push('simulate: expected true or false')
  return out
}

/**
 * A model to serve, as `--twin` names it: one of the build's own by name; a model file; or a file of settings that
 * names a model and says where its reports come from. Throws with everything that is wrong with it.
 */
export async function readTwin(which: string): Promise<{ model: TwinModel; settings: TwinSettings }> {
  const find = async (name: string, from: string): Promise<unknown> => (Object.hasOwn(BUILT_IN, name) ? (await BUILT_IN[name]()).default : readJson(resolve(from, name)))
  let found = await find(which, '.')
  let settings: TwinSettings = {}
  if (isObject(found) && 'model' in found && !('types' in found)) {
    const problems = settingsProblems(found)
    if (problems.length) throw new Error(`the settings ${which} cannot be used:\n  ${problems.join('\n  ')}`)
    const { model, $schema: _, ...rest } = found
    settings = rest as TwinSettings
    // A model named in a file is looked for beside that file.
    found = typeof model === 'string' ? await find(model, dirname(resolve(which))) : model
  }
  const { model, problems } = readModel(found)
  if (!model) throw new Error(`the model ${which} cannot be used:\n  ${problems.join('\n  ')}`)
  return { model, settings }
}
