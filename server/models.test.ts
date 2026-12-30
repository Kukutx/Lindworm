import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readModel } from '../src/twin/model'
import { advance, prime } from '../src/twin/simulate'
import { TwinState } from '../src/twin/state'
import { settingsProblems } from './twins'

const text = readFileSync('docs/MODELS.md', 'utf8')
const examples = [...text.matchAll(/^```json\n([\s\S]*?)^```/gm)].map(([, json]) => JSON.parse(json) as Record<string, unknown>)

describe('the examples of docs/MODELS.md', () => {
  it('the model reads without a complaint and runs', () => {
    const { model, problems } = readModel(examples.find((e) => 'types' in e))
    expect(problems).toEqual([])
    const state = new TwinState(model!)
    prime(state)
    for (let i = 0; i < 30; i++) advance(state, 1)
    // Two pumps at 40 against a draw of 70: ten an hour, so half an hour adds five.
    expect(state.entities.get('TANK')!.properties.level).toBeCloseTo(62 + 5, 0)
  })
  it("the gateway's settings are ones it takes", () => {
    expect(settingsProblems(examples.find((e) => 'connectors' in e)!)).toEqual([])
    for (const e of examples.filter((e) => 'kind' in e)) expect(settingsProblems({ connectors: [e], ...(e.kind === 'homeassistant' ? { commands: examples.find((c) => 'via' in ((c.commands ?? {}) as object))!.commands } : {}) }), String(e.kind)).toEqual([])
  })
  it('the parts and the command fit into a model', () => {
    const properties = { on: { label: 'On', kind: 'flag', initial: true }, most: { label: 'Most', initial: 100 } }
    const type = { label: 'Battery', size: [1, 1, 1], parts: examples.find(Array.isArray), properties, commands: examples.find((e) => 'limit' in e) }
    expect(type.parts).toHaveLength(2)
    expect(readModel({ id: 'x', title: 'X', places: [{ id: 'A', name: 'A', origin: [0, 0], size: [9, 9] }], types: { battery: type }, entities: [{ id: 'B', type: 'battery', place: 'A', at: [0, 0] }] }).problems).toEqual([])
  })
})
