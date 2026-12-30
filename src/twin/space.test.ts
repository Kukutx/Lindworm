import { describe, expect, it } from 'vitest'
import { readModel, type TwinModel } from './model'
import { advance, prime } from './simulate'
import { footprintOf, gapBetween, Ground, holds, type Footprint } from './space'
import { TwinState } from './state'

const box = (id: string, x: number, z: number, heading = 0, size: [number, number] = [1, 2]): Footprint => footprintOf(id, { x, z, heading }, [size[0], 1, size[1]])
const any = () => true

describe('the ground a thing takes up', () => {
  it('is measured from edge to edge, as each is turned', () => {
    expect(gapBetween(box('a', 0, 0), box('b', 4, 0))).toBeCloseTo(3)
    // Lengthways towards the other, it is half a metre nearer.
    expect(gapBetween(box('a', 0, 0), box('b', 4, 0, 90))).toBeCloseTo(2.5)
    expect(gapBetween(box('a', 0, 0), box('b', 4, 5))).toBeCloseTo(Math.hypot(3, 3))
  })

  it('is no way at all where they touch, cross or stand on one another', () => {
    expect(gapBetween(box('a', 0, 0), box('b', 1, 0))).toBe(0)
    expect(gapBetween(box('a', 0, 0, 0, [10, 1]), box('b', 0, 0, 0, [1, 10]))).toBe(0)
    expect(gapBetween(box('a', 0, 0, 0, [20, 20]), box('b', 3, 3))).toBe(0)
    expect(gapBetween(box('b', 3, 3), box('a', 0, 0, 0, [20, 20]))).toBe(0)
  })

  it('has the outline it has of its own, and none where a hole is cut out', () => {
    const ring = footprintOf('r', { x: 10, z: 0, heading: 0 }, [20, 1, 20], { outline: [[-10, -10], [10, -10], [10, 10], [-10, 10]], holes: [[[-5, -5], [5, -5], [5, 5], [-5, 5]]] })
    expect([holds(ring, 10, 0), holds(ring, 2, 0)]).toEqual([false, true])
    expect(gapBetween(ring, box('a', 10, 0))).toBeCloseTo(4)
    expect(new Ground([ring]).under(box('a', 10, 0), any)).toBeNull()
  })

  it('is the smaller by how much of it there is, not by how far it goes', () => {
    const zone = (id: string, outline: [number, number][]) => footprintOf(id, { x: 0, z: 0, heading: 0 }, [1, 1, 1], { outline })
    const diamond = zone('diamond', [[-10, 0], [0, -10], [10, 0], [0, 10]])
    const slice = zone('slice', [[-9.9, 0], [9.9, 0], [0, 9.9]])
    expect(new Ground([diamond, slice]).under(box('me', 0, 2), any)).toBe('slice')
    expect(new Ground([slice, diamond]).under(box('me', 0, 2), any)).toBe('slice')
    expect(new Ground([slice, diamond]).under(box('me', 0, -2), any)).toBe('diamond')
  })

  it('is found without looking at all of them, and the same as if one had', () => {
    let seed = 7
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const things = Array.from({ length: 300 }, (_, i) => box(`t${i}`, rand() * 80, rand() * 80, rand() * 360, i % 50 ? [1, 2] : [12, 5]))
    const ground = new Ground([...things])
    for (let i = 0; i < 100; i++) {
      const about = box('me', rand() * 90 - 5, rand() * 90 - 5, rand() * 360, i % 9 ? [0.5, 0.5] : [8, 8])
      const gaps = things.map((t) => gapBetween(about, t))
      expect(ground.nearest(about, any)!.gap).toBeCloseTo(Math.min(...gaps), 9)
      expect(ground.within(about, 6, any)).toBe(gaps.filter((g) => g <= 6).length)
      expect(ground.on(about, any)).toBe(things.filter((t) => holds(about, t.x, t.z)).length)
      expect(ground.under(about, any) !== null).toBe(things.some((t) => holds(t, about.x, about.z)))
    }
  })
})

const file = () => ({
  id: 'hall',
  title: 'Hall',
  places: [
    { id: 'H', name: 'Hall', origin: [0, 0], size: [40, 40], floors: [{ id: '0', name: 'Ground', y: 0 }, { id: '1', name: 'Gallery', y: 4 }] },
    { id: 'Y', name: 'Yard', origin: [100, 0], size: [40, 40] },
  ],
  types: {
    person: {
      label: 'Person',
      size: [0.5, 1.8, 0.5],
      stands: 'in',
      properties: { in: { label: 'In', kind: 'ref' }, area: { label: 'Area' } },
      status: { value: "distance('truck', 'driving') < 2 ? 'close' : 'safe'", states: { safe: { label: 'Safe', tone: 'green' }, close: { label: 'Too close', tone: 'red', say: "{id} is {distance('truck') | 1} m from {nearest('truck')}" } } },
      simulate: { area: "area('zone')" },
    },
    truck: {
      label: 'Truck',
      size: [1, 2, 3],
      properties: { on: { label: 'On', kind: 'flag', initial: true } },
      status: { value: "on ? 'driving' : 'parked'", states: { driving: { label: 'Driving', tone: 'green' }, parked: { label: 'Parked', tone: 'grey' } } },
    },
    zone: { label: 'Zone', size: [10, 0.1, 10], status: { value: "inside('person') > 1 ? 'full' : 'free'", states: { free: { label: 'Free', tone: 'green' }, full: { label: 'Full', tone: 'amber', say: '{id} is full' } } } },
  },
  entities: [
    { id: 'Z', type: 'zone', place: 'H', floor: '0', at: [0, 0] },
    { id: 'Z-small', type: 'zone', place: 'H', floor: '0', at: [3, 3], size: [2, 0.1, 2] },
    { id: 'T1', type: 'truck', place: 'H', floor: '0', at: [10, 0] },
    { id: 'T2', type: 'truck', place: 'H', floor: '0', at: [6, 0], properties: { on: false } },
    { id: 'P1', type: 'person', place: 'H', floor: '0', at: [3, 0] },
  ],
})
const read = (value: unknown = file()): TwinModel => {
  const { model, problems } = readModel(value)
  if (!model) throw new Error(problems.join('\n'))
  return model
}

describe('formulas that ask what is where', () => {
  it('say what is nearest, how far off it is, and how many are about', () => {
    const state = new TwinState(read())
    const p = state.entities.get('P1')!
    const ask = (formula: string) => state.value(formula, p)
    expect(ask("nearest('truck')")).toBe('T2')
    expect(ask("distance('truck')")).toBeCloseTo(2.25)
    expect(ask("nearest('truck', 'driving')")).toBe('T1')
    expect(ask("distance('truck', 'driving')")).toBeCloseTo(6.25)
    expect([ask("near('truck', 2)"), ask("near('truck', 3)"), ask("near('truck', 7)"), ask("near('truck', 7, 'driving')")]).toEqual([0, 1, 2, 1])
    expect(ask("area('zone')")).toBe('Z')
    expect(state.value("inside('person')", state.entities.get('Z')!)).toBe(1)
  })

  it('answer nothing where there is nothing to answer: null for a distance, which is under no limit', () => {
    const state = new TwinState(read())
    const p = state.entities.get('P1')!
    expect(state.value("distance('person')", p)).toBeNull()
    expect(state.value("distance('person') < 5", p)).toBe(false)
    expect(state.value("near('person', 100)", p)).toBe(0)
  })

  it('take in the same storey of the same place only', () => {
    const state = new TwinState(read())
    const p = state.entities.get('P1')!
    for (const where of [{ floor: '1' }, { place: 'Y', floor: null }]) {
      state.report({ id: 'P1', ...where })
      expect(state.value("nearest('truck')", p)).toBeNull()
      expect(state.value("area('zone')", p)).toBeNull()
    }
  })

  it('find the smaller of two areas, one in the other', () => {
    const state = new TwinState(read())
    state.report({ id: 'P1', pose: { x: 3, z: 3 } })
    expect(state.value("area('zone')", state.entities.get('P1')!)).toBe('Z-small')
  })

  it('do not take the driver of a truck for one in its way', () => {
    const state = new TwinState(read())
    state.report({ id: 'P1', properties: { in: 'T1' } })
    prime(state)
    expect(state.value("nearest('truck')", state.entities.get('P1')!)).toBe('T2')
    expect(state.value("near('person', 50)", state.entities.get('T1')!)).toBe(0)
    expect(state.value("near('person', 50)", state.entities.get('T2')!)).toBe(1)
  })

  it('tell the feed of a state that another has brought about, once', () => {
    const state = new TwinState(read())
    state.arrive('P2', { type: 'person', place: 'H', floor: '0', at: [-3, 0] })
    advance(state, 1)
    // Both were there from the beginning: that is no news.
    expect(state.events).toEqual([])
    state.report({ id: 'T1', pose: { x: 5, z: 0 } })
    advance(state, 2)
    expect(state.events).toMatchObject([{ entity: 'P1', params: { "distance('truck') | 1": '1.3', "nearest('truck')": 'T1' } }])
    state.arrive('P3', { type: 'person', place: 'H', floor: '0', at: [-3, 2] })
    state.remove('P2')
    state.remove('P1')
    advance(state, 1)
    state.arrive('P4', { type: 'person', place: 'H', floor: '0', at: [-3, -2] })
    advance(state, 1)
    expect(state.events.map((e) => e.entity)).toEqual(['Z', 'P1'])
  })

  it('ask of where things are once those on foot have gone their way', () => {
    const { model, problems } = readModel({
      id: 'w',
      title: 'W',
      places: [{ id: 'A', name: 'A', origin: [0, 0], size: [200, 40] }],
      types: {
        post: { label: 'Post', size: [1, 1, 1] },
        walker: {
          label: 'Walker',
          size: [0.5, 1.8, 0.5],
          stands: 'at',
          speed: "100 + near('walker', 0)",
          properties: { at: { label: 'At', kind: 'ref' } },
          status: { value: "distance('walker') < 2 ? 'met' : 'alone'", states: { met: { label: 'Met', tone: 'red', say: '{id} met another' }, alone: { label: 'Alone', tone: 'green' } } },
        },
      },
      entities: [{ id: 'P', type: 'post', place: 'A', at: [90, 0] }, ...[0, 10].map((x) => ({ id: `W${x}`, type: 'walker', place: 'A', at: [x, 0], properties: { at: null } }))],
    })
    if (!model) throw new Error(problems.join())
    const state = new TwinState(model)
    prime(state)
    for (const id of ['W0', 'W10']) state.report({ id, properties: { at: 'P' } })
    advance(state, 0.1)
    expect(state.entities.get('W10')!.x - state.entities.get('W0')!.x).toBeCloseTo(10)
    expect(state.value("distance('walker')", state.entities.get('W0')!)).toBeCloseTo(9.5)
    expect(state.events).toEqual([])
  })

  it('go by what is known: an area is there from the start, a truck nobody has heard of is not', () => {
    const state = new TwinState(read(), true)
    const [zone, truck, person] = ['Z', 'T1', 'P1'].map((id) => state.entities.get(id)!)
    expect([zone, truck, person].map((e) => state.known(e))).toEqual([true, true, false])
    expect(state.statusOf(zone)).toBe('free')
    const other = read({ ...file(), types: { ...file().types, truck: { ...file().types.truck, silent: 1 } } })
    const heard = new TwinState(other, true)
    expect(heard.value("distance('truck')", heard.entities.get('P1')!)).toBeNull()
    heard.report({ id: 'T1' }, 1000)
    expect(heard.value("distance('truck')", heard.entities.get('P1')!)).toBeCloseTo(6.25)
  })
})

describe('a model that asks what is where', () => {
  const problems = (formula: string, change: (f: ReturnType<typeof file>) => unknown = (f) => ({ ...f, types: { ...f.types, zone: { ...f.types.zone, line: `{${formula}}` } } })) => readModel(change(file())).problems
  it('is told what it asks wrongly', () => {
    expect(problems("inside('person', 'close')")).toEqual([])
    expect(problems("near('person', 2 + 1, 'close')")).toEqual([])
    expect(problems("inside('robot')")).toEqual(['types.zone.line: no type "robot"'])
    expect(problems("near('person')")).toEqual(["types.zone.line: near('person', …) needs how many metres"])
    expect(problems("near('person', 3, 'flying')")).toEqual(['types.zone.line: person has no state "flying"'])
    expect(problems("distance('person', 'safe', 3)")).toEqual(["types.zone.line: distance('person', …) is given too much"])
    expect(problems('', (f) => ({ ...f, kpis: [{ key: 'k', label: 'K', value: "distance('person')" }] }))).toEqual(["kpis[0].value: distance('person') asks what is about one thing, and here it is asked of none"])
  })
})
