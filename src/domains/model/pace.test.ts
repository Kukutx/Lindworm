import { describe, expect, it } from 'vitest'
import { readModel, type TwinModel } from '../../twin/model'
import { advance, canRun, prime } from '../../twin/simulate'
import { TwinState } from '../../twin/state'
import { MODELS } from './load'

/**
 * What a step costs. The machine that runs this may be busy or slow, so nothing here is held to what a good one takes:
 * the first test compares a model with a larger one of its kind, and the second allows many times what was measured.
 */
const read = (file: unknown): TwinModel => {
  const { model, problems } = readModel(file)
  expect(problems).toEqual([])
  return model!
}
/** The least of several runs, in ms a step: whatever else goes on only ever adds to one. */
function stepOf(model: TwinModel, steps: number, runs = 5) {
  const state = new TwinState(model)
  prime(state)
  const minutes = model.clock?.step ?? 0.5
  let least = Infinity
  for (let run = 0; run < runs; run++) {
    const from = performance.now()
    for (let i = 0; i < steps; i++) advance(state, minutes)
    least = Math.min(least, (performance.now() - from) / steps)
  }
  return least
}

/** A yard of `n` carts that ask what is near them, beside `n` tanks that are added up by what they stand at. */
const yard = (n: number) => {
  const side = Math.ceil(Math.sqrt(n)) * 6
  const spots = (dx: number) => Array.from({ length: n }, (_, i): [number, number] => [(i % (side / 6)) * 6 - side / 2 + dx, Math.floor(i / (side / 6)) * 6 - side / 2])
  return read({
    id: 'yard',
    title: 'Yard',
    places: [{ id: 'Y', name: 'Yard', origin: [0, 0], size: [side + 12, side + 12] }],
    types: {
      cart: { label: 'Cart', size: [1, 1, 1], properties: { gap: { label: 'Gap', initial: 0 }, close: { label: 'Close', initial: 0 }, load: { label: 'Load', initial: 1 } }, simulate: { gap: "distance('tank')", close: "near('cart', 7)", load: 'min(9, load + dt)' }, status: { value: "gap < 1 ? 'tight' : 'free'", states: { tight: { label: 'Tight', tone: 'red', say: '{id} is tight' }, free: { label: 'Free', tone: 'green' } } } },
      tank: { label: 'Tank', size: [2, 2, 2], properties: { level: { label: 'Level', initial: 5 }, share: { label: 'Share', initial: 0 } }, simulate: { level: 'level * 0.99 + rand()', share: "level / max(1, sum('tank.level'))" } },
    },
    entities: [...spots(0).map((at, i) => ({ id: `C-${i}`, type: 'cart', place: 'Y', at })), ...spots(3).map((at, i) => ({ id: `T-${i}`, type: 'tank', place: 'Y', at }))],
    kpis: [],
  })
}

describe('a step of the simulation', () => {
  it('costs as many times more as there are things, and not the square of that', { timeout: 60_000, retry: 2 }, () => {
    const [few, many] = [stepOf(yard(250), 20), stepOf(yard(2000), 4)]
    // Eight times the things: about eight times the time, sixty-four if each looked at all the others. On a busy machine it has
    // been 24, as the larger one no longer fits what a processor keeps at hand: halfway, and looked at again before it counts.
    console.info(`${few.toFixed(3)} ms for 500 things, ${many.toFixed(3)} ms for 4000: ${(many / few).toFixed(1)} times`)
    expect(many / few, `${few.toFixed(2)} ms for 500 things, ${many.toFixed(2)} ms for 4000`).toBeLessThan(36)
  })

  it('of each example leaves a frame its time', { timeout: 60_000 }, async () => {
    const took: Record<string, number> = {}
    for (const [id, load] of Object.entries(MODELS)) {
      const model = read((await load()).default)
      if (canRun(model)) took[id] = stepOf(model, 60)
    }
    expect(Object.keys(took).length).toBeGreaterThan(3)
    for (const [id, ms] of Object.entries(took)) expect(ms, `ms a step of ${id}`).toBeLessThan(6)
    console.info(`ms a step: ${Object.entries(took).map(([id, ms]) => `${id} ${ms.toFixed(3)}`).join(', ')}`)
  })
})
