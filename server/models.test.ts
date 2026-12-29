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
  })
})
