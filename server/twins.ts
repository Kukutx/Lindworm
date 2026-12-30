import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { MODELS } from '../src/domains/model/builtIn'
import { compile } from '../src/twin/expression'
import { MAPPING_KEYS } from '../src/twin/mapping'
import { readModel, type TwinModel } from '../src/twin/model'
import { SOURCES, type Connector, type SourceKind } from './sources'
import type { TwinSettings } from './twin'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function readJson(file: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    throw new Error(`there is no file ${file}, and no model of that name (${Object.keys(MODELS).join(', ')})`)
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not JSON: ${(error as Error).message}`)
  }
}

/** What is wrong with commands that go through a connector. */
function sendProblems({ via, send, ...rest }: Record<string, unknown>, connectors: Record<string, unknown>[], kinds: Readonly<Record<string, SourceKind>>): string[] {
  const out = Object.keys(rest).map((key) => `commands.${key}: there is no such setting beside "via"`)
  const named = connectors.filter((c) => c.name === via)
  const kind = String(named[0]?.kind ?? 'http')
  if (typeof via !== 'string' || named.length !== 1) out.push(`commands.via: expected the name of one connector${named.length > 1 ? `, and ${named.length} are called "${String(via)}"` : ''}`)
  else if (Object.hasOwn(kinds, kind) && !kinds[kind].sends) out.push(`commands.via: a connector of the kind ${kind} sends nothing`)
  if (!isObject(send) || !Object.keys(send).length) out.push('commands.send: expected the model\'s commands by name, each with what it goes "to"')
  else
    for (const [name, as] of Object.entries(send)) {
      if (!isObject(as) || typeof as.to !== 'string' || !as.to) {
        out.push(`commands.send.${name}: expected what it goes "to"`)
        continue
      }
      for (const key of Object.keys(as)) if (!['to', 'value'].includes(key)) out.push(`commands.send.${name}.${key}: there is no such setting`)
      try {
        if (as.value !== undefined) compile(String(as.value))
      } catch (error) {
        out.push(`commands.send.${name}.value: ${(error as Error).message}`)
      }
    }
  return out
}

const SETTINGS = ['$schema', 'model', 'connectors', 'mappings', 'simulate', 'commands', 'history']

/** What is wrong with a gateway's settings, each with where. */
export function settingsProblems(s: Record<string, unknown>, more: Readonly<Record<string, SourceKind>> = {}): string[] {
  const kinds: Readonly<Record<string, SourceKind>> = { ...SOURCES, ...more }
  const out: string[] = []
  for (const key of Object.keys(s)) if (!SETTINGS.includes(key)) out.push(`${key}: there is no such setting`)
  const url = (where: string, value: unknown) => {
    if (typeof value !== 'string' || !/^https?:$/.test(URL.parse(value)?.protocol ?? '')) out.push(`${where}: expected an http or https address`)
  }
  const mapping = (where: string, value: unknown) => {
    if (!isObject(value) || !(typeof value.id === 'string' || isObject(value.tags))) return void out.push(`${where}: expected a mapping, with the path of the "id" at least, or "tags"`)
    for (const key of Object.keys(value)) if (!MAPPING_KEYS.includes(key)) out.push(`${where}.${key}: there is no such setting`)
    if (value.forget !== undefined && !(typeof value.forget === 'number' && value.forget >= 0)) out.push(`${where}.forget: expected seconds, 0 or more`)
  }
  if (s.connectors !== undefined && !Array.isArray(s.connectors)) out.push('connectors: expected a list')
  else
    for (const [i, c] of ((s.connectors ?? []) as unknown[]).entries()) {
      if (!isObject(c)) out.push(`connectors[${i}]: expected an object`)
      else {
        const { kind = 'http' } = c
        if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) out.push(`connectors[${i}].kind: expected ${Object.keys(kinds).join(', ')}`)
        else {
          for (const key of Object.keys(c)) if (!['kind', 'name', 'url', 'headers', 'mapping', ...kinds[kind].settings].includes(key)) out.push(`connectors[${i}].${key}: there is no such setting`)
          out.push(...kinds[kind].problems(c as unknown as Connector).map((what) => `connectors[${i}].${what}`))
        }
        mapping(`connectors[${i}].mapping`, c.mapping)
      }
    }
  if (s.mappings !== undefined && !isObject(s.mappings)) out.push('mappings: expected mappings by name')
  else for (const [name, m] of Object.entries((s.mappings ?? {}) as object)) mapping(`mappings.${name}`, m)
  if (isObject(s.commands) && 'via' in s.commands) out.push(...sendProblems(s.commands, Array.isArray(s.connectors) ? s.connectors.filter(isObject) : [], kinds))
  else if (s.commands !== undefined) url('commands.url', isObject(s.commands) ? s.commands.url : undefined)
  if (s.simulate !== undefined && typeof s.simulate !== 'boolean') out.push('simulate: expected true or false')
  return out
}

/**
 * A model to serve, as `--twin` names it: one of the build's own by name; a model file; or a file of settings that
 * names a model and says where its reports come from. Throws with everything that is wrong with it.
 */
export async function readTwin(which: string, sources: Readonly<Record<string, SourceKind>> = {}): Promise<{ model: TwinModel; settings: TwinSettings }> {
  const find = async (name: string, from: string): Promise<unknown> => (Object.hasOwn(MODELS, name) ? (await MODELS[name]()).default : readJson(resolve(from, name)))
  let found = await find(which, '.')
  let settings: TwinSettings = {}
  if (isObject(found) && 'model' in found && !('types' in found)) {
    const problems = settingsProblems(found, sources)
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
