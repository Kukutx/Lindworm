import { describe, expect, it } from 'vitest'
import { KEYS } from '../../twin/model'
import { MODELS } from './load'
import { ICONS } from './panels/icons'

type Schema = Record<string, unknown> & { $defs: Record<string, Schema>; properties: Record<string, Schema> }
const [schema] = Object.values(import.meta.glob<Schema>('../../../public/lindworm.model.schema.json', { import: 'default', eager: true }))

const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
/** As much of JSON Schema as the file uses: what does not fit, and where. A keyword it does not know is a failure too. */
function misfits(value: unknown, s: Schema, at = ''): string[] {
  const out: string[] = []
  const no = (why: string) => void out.push(`${at || '/'}: ${why}`)
  for (const [key, rule] of Object.entries(s)) {
    const n = rule as number
    switch (key) {
      case '$schema': case 'title': case 'description': case 'default': case '$defs': case 'properties':
        break
      case '$ref':
        out.push(...misfits(value, schema.$defs[(rule as string).replace('#/$defs/', '')], at))
        break
      case 'type': {
        const kind = kindOf(value)
        const wanted = [rule].flat()
        if (!wanted.includes(kind) && !(wanted.includes('integer') && Number.isInteger(value))) no(`is ${kind}, not ${wanted.join(' or ')}`)
        break
      }
      case 'enum':
        if (!(rule as unknown[]).includes(value)) no(`${JSON.stringify(value)} is none of the choices`)
        break
      case 'const':
        if (value !== rule) no(`is not ${JSON.stringify(rule)}`)
        break
      case 'pattern':
        if (typeof value === 'string' && !new RegExp(rule as string).test(value)) no(`"${value}" does not match`)
        break
      case 'minLength': if (typeof value === 'string' && value.length < n) no('too short'); break
      case 'minimum': if (typeof value === 'number' && value < n) no('too small'); break
      case 'maximum': if (typeof value === 'number' && value > n) no('too large'); break
      case 'exclusiveMinimum': if (typeof value === 'number' && value <= n) no('too small'); break
      case 'minItems': if (Array.isArray(value) && value.length < n) no('too few'); break
      case 'maxItems': if (Array.isArray(value) && value.length > n) no('too many'); break
      case 'items': if (Array.isArray(value)) value.forEach((v, i) => out.push(...misfits(v, rule as Schema, `${at}/${i}`))); break
      case 'required': if (kindOf(value) === 'object') for (const k of rule as string[]) if (!(k in (value as object))) no(`has no "${k}"`); break
      case 'propertyNames': if (kindOf(value) === 'object') for (const k of Object.keys(value as object)) out.push(...misfits(k, rule as Schema, `${at}/${k}`)); break
      case 'oneOf': if ((rule as Schema[]).filter((one) => !misfits(value, one).length).length !== 1) no('fits not exactly one of the choices'); break
      case 'additionalProperties':
        if (kindOf(value) === 'object')
          for (const [k, v] of Object.entries(value as object)) {
            if (Object.hasOwn(s.properties ?? {}, k)) continue
            if (rule === false) no(`there is no "${k}"`)
            else out.push(...misfits(v, rule as Schema, `${at}/${k}`))
          }
        break
      default:
        no(`the schema says "${key}", which this test cannot check`)
    }
  }
  if (kindOf(value) === 'object') for (const [k, v] of Object.entries(value as object)) if (Object.hasOwn(s.properties ?? {}, k)) out.push(...misfits(v, s.properties[k], `${at}/${k}`))
  return out
}

describe('the schema an editor checks a model file with', () => {
  it('names the settings the view reads, and no others', () => {
    for (const [name, keys] of Object.entries(KEYS)) {
      const { properties } = name === 'model' ? schema : schema.$defs[name]
      expect(Object.keys(properties).sort(), name).toEqual(keys.split(' ').sort())
    }
    expect((schema.$defs.icon.enum as string[]).toSorted()).toEqual(Object.keys(ICONS).sort())
  })

  it.each(Object.keys(MODELS))('accepts %s as it ships', async (name) => {
    expect(misfits((await MODELS[name]()).default, schema)).toEqual([])
  })

  it('accepts the models of the examples', () => {
    const examples = import.meta.glob<unknown>('../../../examples/*/home.json', { import: 'default', eager: true })
    expect(Object.keys(examples).length).toBeGreaterThan(0)
    for (const [file, model] of Object.entries(examples)) expect(misfits(model, schema), file).toEqual([])
  })

  it('refuses a slip', () => {
    const model = { id: 'a', title: 'A', places: [{ id: 'P', name: 'P', origin: [0, 0], size: [1] }], types: { pump: { label: 'Pump', size: [1, 1, 1], colour: 'red' } }, entities: [{ id: 'x' }] }
    expect(misfits(model, schema)).toEqual(['/places/0/size: too few', '/types/pump: there is no "colour"', '/entities/0: has no "type"'])
  })
})
