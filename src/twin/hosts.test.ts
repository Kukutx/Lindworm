import { describe, expect, it } from 'vitest'
import { guestsOf, settle } from './hosts'
import { readModel, type TwinModel } from './model'
import { advance, canRun, prime } from './simulate'
import { TwinState } from './state'

/** A clinic of two buildings, one of them with storeys: people come, wait for a bed, lie in it and go. */
const file = (): TwinModel => ({
  id: 'clinic',
  title: 'Clinic',
  clock: { start: 600, rate: 1 },
  places: [
    { id: 'A', name: 'A', origin: [0, 0], size: [40, 30], floors: [{ id: 'G', name: 'Ground', y: 0 }, { id: '1', name: 'First', y: 4 }], view: { floor: 'G' } },
    { id: 'B', name: 'B', origin: [100, 0], size: [40, 30] },
  ],
  types: {
    guest: {
      label: 'Guest',
      size: [0.6, 1.6, 0.6],
      stands: 'at',
      speed: '60',
      properties: { at: { label: 'At', kind: 'ref' }, left: { label: 'Left', initial: 0 }, got: { label: 'Got', kind: 'text', hidden: true } },
      simulate: { got: "at == null || at == 'HALL' ? next('bed', 'free') : null", at: 'got != null ? got : at', left: 'got != null ? 30 : left - dt' },
      leaves: "at != 'HALL' && at != null && left <= 0",
    },
    bed: {
      label: 'Bed',
      size: [1, 0.6, 2],
      spots: [[0, 0, 0.5]],
      properties: {},
      status: { value: "count('guest[at]') > 0 ? 'taken' : 'free'", states: { free: { label: 'Free', tone: 'green' }, taken: { label: 'Taken', tone: 'blue' } } },
    },
    hall: { label: 'Hall', size: [1, 0.1, 1], properties: { people: { label: 'People', initial: 0 } }, simulate: { people: "count('guest[at]')" } },
    cart: { label: 'Cart', size: [2, 1, 3], properties: {} },
    crate: { label: 'Crate', size: [0.5, 0.5, 0.5], stands: 'on', properties: { on: { label: 'On', kind: 'ref' } } },
  },
  entities: [
    { id: 'HALL', type: 'hall', place: 'A', floor: 'G', at: [-10, 0], size: [6, 0.1, 4] },
    { id: 'BED-{n}', type: 'bed', place: 'A', floor: '1', at: [0, 0, 90], repeat: { count: 2, step: [4, 0], pad: 1 } },
    { id: 'CART', type: 'cart', place: 'B', at: [5, 5, 90] },
    { id: 'BOX-1', type: 'crate', properties: { on: 'CART' } },
  ],
})
const made = (change?: (m: TwinModel) => void) => {
  const source = file()
  change?.(source)
  const { model, problems } = readModel(source)
  expect(problems).toEqual([])
  const state = new TwinState(model!)
  prime(state)
  return state
}
const guest = (state: TwinState, id: string, at: string | null, x = 0) => {
  const e = state.arrive(id, { type: 'guest', place: 'A', floor: 'G', at: [x, 0] })!
  e.properties.at = at
  state.touch()
  return e
}

describe('what stands at another thing', () => {
  it('is where that is: in its place, on its storey, turned with it, and goes along', () => {
    const state = made()
    const [box, cart] = [state.entities.get('BOX-1')!, state.entities.get('CART')!]
    expect(box).toMatchObject({ place: 'B', there: true, heading: 90 })
    const [dx, dz] = [box.x - cart.x, box.z - cart.z]
    cart.x += 7
    settle(state, 0.01)
    expect([box.x - cart.x, box.z - cart.z]).toEqual([expect.closeTo(dx), expect.closeTo(dz)])
    expect(guestsOf(state, cart)).toEqual([box])
    // On what is not there it stays where it was.
    state.remove('CART')
    settle(state, 1)
    expect(box).toMatchObject({ host: null, there: false, place: 'B' })
  })

  it('walks to it at its own speed, and is on another storey at once', () => {
    const state = made()
    const e = guest(state, 'g', 'HALL', 2)
    settle(state, 0.1)
    expect(e.moving).toBe(true)
    expect(e.x).toBeLessThan(2)
    expect(e.x).toBeGreaterThan(-10)
    settle(state, 1)
    expect(e).toMatchObject({ there: true, floor: 'G' })
    e.properties.at = 'BED-2'
    settle(state, 0.001)
    expect(e).toMatchObject({ there: true, floor: '1', x: 4, y: 0.5, z: 0 })
  })

  it('several stand apart, within its own size, and keep their spots as others leave', () => {
    const state = made()
    const all = ['a', 'b', 'c', 'd'].map((id) => guest(state, id, 'HALL'))
    settle(state, Infinity)
    const spots = all.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`)
    expect(new Set(spots).size).toBe(4)
    for (const e of all) expect([Math.abs(e.x + 10) <= 3, Math.abs(e.z) <= 2]).toEqual([true, true])
    state.remove('a')
    settle(state, 1)
    expect(all.slice(1).map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`)).toEqual(spots.slice(1))
    const late = guest(state, 'late', 'HALL')
    settle(state, Infinity)
    expect(`${late.x.toFixed(2)},${late.z.toFixed(2)}`).toBe(spots[0])
  })

  it('past the last of its spots stand apart on its floor, not on one another', () => {
    const state = made()
    const all = ['a', 'b', 'c'].map((id) => guest(state, id, 'CART'))
    state.typeOf('cart')!.spots = [[0, 0]]
    settle(state, Infinity)
    expect(new Set(all.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`)).size).toBe(3)
  })

  it('that stand at each other hang nothing up', () => {
    const state = made((m) => {
      m.entities.push({ id: 'BOX-2', type: 'crate', properties: { on: 'BOX-3' } }, { id: 'BOX-3', type: 'crate', properties: { on: 'BOX-2' } })
    })
    settle(state, 1)
    expect(Number.isFinite(state.entities.get('BOX-2')!.x)).toBe(true)
  })
})

describe('what comes and goes', () => {
  it('gets one free thing each, though all ask in the same step, and leaves it to the next', () => {
    const state = made()
    const all = ['a', 'b', 'c'].map((id) => guest(state, id, 'HALL'))
    advance(state, 0.5)
    expect(all.map((e) => e.properties.at)).toEqual(['BED-1', 'BED-2', 'HALL'])
    advance(state, 40)
    expect(state.entities.has('a')).toBe(false)
    expect(all[2].properties.at).toBe('BED-1')
  })

  it('may go by chance, so many a minute, in a model that says nothing else of what happens', () => {
    const state = made((m) => {
      for (const t of Object.values(m.types)) delete t.simulate
      m.types.guest.leaves = 'chance(0.1)'
    })
    expect(canRun(state.model)).toBe(true)
    for (let i = 0; i < 400; i++) guest(state, `g${i}`, null)
    advance(state, 1)
    // One in ten a minute, give or take what 400 of them give or take.
    expect(state.ofType('guest').length).toBeGreaterThan(330)
    expect(state.ofType('guest').length).toBeLessThan(390)
  })

  it('comes as often as its rate says, whatever the step, and is the same from the same start', () => {
    const come = (step: number) => {
      const state = made((m) => {
        m.clock!.step = step
        m.types.guest.leaves = 'false'
        m.arrivals = [{ type: 'guest', id: 'G-{n}', place: 'A', floor: 'G', at: [0, 0], rate: '4', set: { at: "'HALL'" }, most: 5000 }]
      })
      advance(state, 100)
      return state
    }
    for (const step of [0.1, 5]) expect(Math.abs(come(step).ofType('guest').length - 400)).toBeLessThan(80)
    const [a, b] = [come(5), come(5)]
    expect(a.capture()).toEqual(b.capture())
    expect(a.entities.has('G-1')).toBe(true)
  })

  it('goes on counting after it was put back, and stops at the most there may be', () => {
    const state = made((m) => {
      m.arrivals = [{ type: 'crate', id: 'C-{n}', place: 'B', at: [0, 0], rate: '3', most: 4 }]
    })
    advance(state, 20)
    expect(state.ofType('crate')).toHaveLength(4)
    const kept = JSON.parse(JSON.stringify(state.capture()))
    const other = made()
    other.restore(kept)
    expect(other.arrived).toEqual(state.arrived)
    expect(other.capture()).toEqual(kept)
  })
})

describe('storeys', () => {
  it('are reported by name; one the place does not have is none', () => {
    const state = made()
    state.report({ id: 'CART', place: 'A', floor: '1' })
    expect(state.entities.get('CART')).toMatchObject({ place: 'A', floor: '1' })
    state.report({ id: 'CART', floor: '9' })
    expect(state.entities.get('CART')!.floor).toBeNull()
    state.report({ id: 'CART', floor: '1' })
    state.report({ id: 'CART', place: 'B' })
    expect(state.entities.get('CART')).toMatchObject({ place: 'B', floor: null })
  })

  it('a recording made before there were any still opens', () => {
    const state = made()
    const kept = JSON.parse(JSON.stringify(state.capture()))
    for (const e of Object.values<Record<string, unknown>>(kept.entities)) for (const key of ['floor', 'size', 'host', 'spot', 'there']) delete e[key]
    state.restore(kept)
    expect(state.entities.get('CART')).toMatchObject({ floor: null, size: null, host: null })
  })
})

describe('a model file with these in it', () => {
  it('says what is wrong with them, and where', () => {
    const { problems } = readModel({
      ...file(),
      places: [{ id: 'A', name: 'A', origin: [0, 0], size: [4, 4], view: { floor: '7' }, floors: [{ id: 'G', name: 'G', y: 'low' }, { id: 'G', name: 'G', y: 0 }] }],
      types: {
        bed: { label: 'Bed', size: [1, 1, 1], stands: 'where', spots: [[1]], leaves: 'gone', parts: [{ size: [1, 1, 1], status: true, shade: { value: 'heat', from: 1, to: 1 } }] },
        guest: { label: 'Guest', size: [1, 1, 1], properties: { at: { label: 'At', kind: 'text' }, got: { label: 'Got' } }, simulate: { got: "next('bed', 'free')" } },
      },
      entities: [{ id: 'x', type: 'bed', place: 'A', floor: '3', at: [0, 0], size: [0, 1, 1] }],
      arrivals: [{ type: 'bed', id: 'B', rate: 'often' }, { type: 'nobody', id: 'N-{n}', rate: '1' }],
    })
    expect(problems.toSorted()).toEqual(
      [
        'places[0].floors[0].y: expected metres',
        'places[0].floors[1].id: "G" is already a floor of A',
        'places[0].view.floor: A has no floor "7"',
        'types.bed.leaves: bed has no property "gone"',
        'types.bed.parts[0].shade.value: bed has no property "heat"',
        'types.bed.parts[0].shade: a part has the colour of its status or of a figure, not both',
        'types.bed.parts[0].shade: needs two different numbers, "from" and "to"',
        'types.bed.spots[0]: expected 2 or 3 numbers',
        'types.bed.stands: no property "where" of the kind "ref"',
        `types.guest.simulate.got: next('bed', …) needs one of its states`,
        'entities[0].floor: A has no floor "3"',
        'entities[0].size: has to be more than nothing',
        'arrivals[0].id: expected an id with {n} in it',
        'arrivals[0].rate: "often" means nothing here: a figure of many things is asked for as in sum(\'pump.flow\')',
        'arrivals[1].type: no type "nobody"',
      ].toSorted(),
    )
  })
})
