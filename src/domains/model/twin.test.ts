import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sequenced } from '../../twin/follow'
import { readModel, type TwinModel } from '../../twin/model'
import type { TwinCommand, TwinMessage, TwinSnapshot } from '../../twin/protocol'
import { fitted, findModel, ModelError } from './load'
import { stateOf } from './panels/reading'
import { Twin, type TwinFeed } from './twin'
import { kpiOf, statusOf } from './words'

const FILE = {
  id: 'cold',
  title: 'Cold rooms',
  places: [
    { id: 'A', name: 'Room A', origin: [0, 0], size: [20, 20] },
    { id: 'B', name: 'Room B', origin: [40, 0], size: [20, 20] },
  ],
  types: {
    sensor: { label: 'Sensor', size: [1, 1, 1], silent: 2, properties: { temp: { label: 'Temperature', initial: 4, chart: true } }, commands: { reset: { label: 'Reset', set: { temp: '4' } } } },
    cart: { label: 'Cart', size: [1, 1, 1], properties: { load: { label: 'Load', initial: 0 } } },
  },
  entities: [
    { id: 'S1', type: 'sensor', place: 'A', at: [0, 0] },
    { id: 'S2', type: 'sensor', place: 'B', at: [0, 0] },
    { id: 'C1', type: 'cart', place: 'A', at: [-5, 0] },
  ],
  kpis: [
    { key: 'warmest', label: 'Warmest', value: "highest('sensor.temp')" },
    { key: 'load', label: 'Load', value: "sum('cart.load')" },
    { key: 'all', label: 'All', value: "total('cart.load')" },
  ],
  rules: [{ id: 'warm', type: 'sensor', when: 'temp > 8', severity: 'critical', text: '{id} is at {temp | 1}' }],
}
const read = (file: unknown = FILE): TwinModel => {
  const { model, problems } = readModel(file)
  expect(problems).toEqual([])
  return model!
}

/** A backend that says what the test has it say. */
function backend(snapshot: Partial<TwinSnapshot> = {}) {
  let say: (m: Sequenced<TwinMessage>) => void = () => {}
  let up: (on: boolean) => void = () => {}
  let seq = 0
  const sent: TwinCommand[] = []
  const feed: TwinFeed = {
    snapshot: async () => ({ version: 'v2', seq, clock: 600, entities: [], events: [], ...snapshot }),
    subscribe(onMessage, onLink) {
      say = onMessage
      up = onLink!
      up(true)
      return () => {}
    },
    async send(command) {
      sent.push(command)
      return { ok: true }
    },
  }
  return { feed, sent, link: (on: boolean) => up(on), tell: (m: TwinMessage) => say({ ...m, seq: ++seq } as Sequenced<TwinMessage>) }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  return () => vi.useRealTimers()
})

describe('a twin that follows a backend', () => {
  it('offers the commands the backend takes from whoever is looking, and all of them where it does not say', async () => {
    const offered = async (may?: TwinSnapshot['may']) => {
      const twin = new Twin(read())
      twin.start(backend({ entities: [{ id: 'S1', properties: { temp: 5 } }], ...(may ? { may } : {}) }).feed)
      await settle()
      return twin.offers(twin.state.entities.get('S1')!, 'reset')
    }
    expect(await offered()).toBe(true)
    expect(await offered({ sensor: ['reset'] })).toBe(true)
    expect(await offered({ sensor: [] })).toBe(false)
    expect(await offered({})).toBe(false)
  })

  it('shows what it is told, and only that', async () => {
    const twin = new Twin(read())
    const { feed, tell, sent } = backend({ entities: [{ id: 'S1', properties: { temp: 5 } }] })
    twin.start(feed)
    await settle()
    expect(twin.link).toBe('live')
    expect(twin.state.entities.get('S1')!.properties.temp).toBe(5)
    tell({ type: 'entity', entity: { id: 'S1', properties: { temp: 9.5 } } })
    twin.observe()
    expect(twin.findings.map((f) => f.entity.id)).toEqual(['S1'])
    // Something the model does not list, of a type it knows; then of one it does not.
    tell({ type: 'entity', entity: { id: 'C9', type: 'cart', place: 'B', properties: { load: 3 } } })
    tell({ type: 'entity', entity: { id: 'X', type: 'ghost' } })
    expect(twin.state.entities.has('C9')).toBe(true)
    expect(twin.state.entities.has('X')).toBe(false)
    tell({ type: 'gone', id: 'C9' })
    expect(twin.state.entities.has('C9')).toBe(false)
    // A command is only asked for: what comes of it is the backend's to tell.
    expect(await twin.command({ type: 'command', entity: 'S1', command: 'reset' })).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    expect(twin.state.entities.get('S1')!.properties.temp).toBe(9.5)
    twin.stop()
  })

  it('does not pass off what the demo starts with as something measured', async () => {
    const file = structuredClone(FILE) as typeof FILE & { types: { sensor: { status?: unknown; properties: Record<string, unknown> } } }
    file.types.sensor.status = { value: "temp > 8 ? 'warm' : 'fine'", states: { warm: { label: 'Warm', tone: 'red' }, fine: { label: 'Fine', tone: 'green' } } }
    file.types.sensor.properties.limit = { label: 'Limit', initial: 8 }
    file.rules[0].when = 'temp < 20'
    const twin = new Twin(read(file))
    const [warmest] = twin.model.kpis!
    expect(kpiOf(twin, warmest, null).text).toBe('4')
    const { feed, tell } = backend()
    twin.start(feed)
    await settle()
    twin.observe()
    const [s1, s2] = ['S1', 'S2'].map((id) => twin.state.entities.get(id)!)
    // A reading is not known, a setting is.
    expect(s1.properties).toEqual({ temp: null, limit: 8 })
    expect(statusOf(twin, s1)).toEqual({ label: 'No data', tone: 'grey' })
    expect(kpiOf(twin, warmest, null).text).toBe('—')
    expect(twin.findings).toEqual([])
    expect(twin.series.of('kpi:warmest@*', twin.state.clock, 60)).toEqual([])
    tell({ type: 'entity', entity: { id: 'S1', properties: { temp: 9 } } })
    twin.step(1.1)
    twin.observe()
    expect(statusOf(twin, s1).label).toBe('Warm')
    expect(kpiOf(twin, warmest, ['A']).text).toBe('9')
    expect(kpiOf(twin, warmest, ['B']).text).toBe('—')
    expect(statusOf(twin, s2).label).toBe('No data')
    expect(twin.findings.map((f) => f.entity.id)).toEqual(['S1'])
    // Something is tried out from what is known, and for the rest from what the model starts with.
    const tried = twin.state.supposed()
    expect([tried.entities.get('S1')!.properties.temp, tried.entities.get('S2')!.properties.temp]).toEqual([9, 4])
    expect(s2.properties.temp).toBeNull()
    twin.stop()
  })

  it('keeps what a deployment has switched off out of what it is told, and shows what comes from there', async () => {
    const twin = new Twin(fitted(read(), { B: { enabled: false } } as never))
    const said = { entities: [{ id: 'S2', properties: { temp: 50 } }, { id: 'S9', type: 'sensor', place: 'B', properties: { temp: 60 } }, { id: 'S1', type: 'sensor', place: 'A', properties: { temp: 5 } }] }
    const { feed, tell } = backend(said)
    twin.start(feed)
    await settle()
    const shown = () => [...twin.state.entities.keys()].sort()
    expect(shown()).toEqual(['C1', 'S1'])
    tell({ type: 'entity', entity: { id: 'S9', properties: { temp: 61 } } })
    tell({ type: 'entity', entity: { id: 'S8', type: 'sensor', place: 'B' } })
    tell({ type: 'event', event: { text: 'Alarm at S9', entity: 'S9' } })
    expect(shown()).toEqual(['C1', 'S1'])
    expect(twin.state.events).toEqual([])
    expect(twin.value(twin.model.kpis![0].value, null)).toBe(5)
    // One goes there, and one comes from there with what was last told of it.
    tell({ type: 'entity', entity: { id: 'C1', place: 'B' } })
    tell({ type: 'entity', entity: { id: 'S9', place: 'A' } })
    expect(shown()).toEqual(['S1', 'S9'])
    expect(twin.state.entities.get('S9')).toMatchObject({ place: 'A', properties: { temp: 61 } })
    tell({ type: 'entity', entity: { id: 'C1', place: 'A' } })
    expect(shown()).toEqual(['C1', 'S1', 'S9'])
    twin.stop()
  })

  it('lets go of what went while it was away, and takes back what the model lists once it is there again', async () => {
    const twin = new Twin(read())
    const said: Partial<TwinSnapshot> = { entities: [{ id: 'S1', properties: { temp: 9 } }] }
    const { feed } = backend(said)
    twin.start(feed)
    await settle()
    expect([...twin.state.entities.keys()]).toEqual(['S1', 'S2', 'C1'])
    Object.assign(said, { entities: [], gone: ['S1'] })
    twin.resync()
    await settle()
    expect([...twin.state.entities.keys()]).toEqual(['S2', 'C1'])
    Object.assign(said, { gone: undefined })
    twin.resync()
    await settle()
    expect([...twin.state.entities.keys()].sort()).toEqual(['C1', 'S1', 'S2'])
    // It is there; what it reads, nobody has said.
    expect(twin.state.entities.get('S1')!.properties.temp).toBeNull()
    twin.stop()
  })

  it('draws the way between two reports of a position, over about the time between them', async () => {
    const twin = new Twin(read())
    const { feed, tell } = backend()
    twin.start(feed)
    await settle()
    const cart = twin.state.entities.get('C1')!
    tell({ type: 'entity', entity: { id: 'C1', pose: { x: -5, z: 0 } } })
    for (let i = 0; i < 20; i++) twin.step(0.1)
    tell({ type: 'entity', entity: { id: 'C1', pose: { x: 5, z: 0 } } })
    for (let i = 0; i < 10; i++) twin.step(0.1)
    expect(cart.x).toBeCloseTo(0, 0)
    expect(cart.moving).toBe(true)
    for (let i = 0; i < 12; i++) twin.step(0.1)
    expect(cart.x).toBe(5)
    expect(cart.heading).toBeCloseTo(90)
    expect(cart.moving).toBe(false)
    twin.stop()
  })

  it('goes by what the backend says of how fast a thing goes, and leaves the feed to it', async () => {
    const rules = [{ id: 'fast', type: 'cart', when: 'pace > 100', severity: 'warning', text: '{id} is fast', say: '{id} went fast' }]
    const twin = new Twin(readModel({ ...FILE, rules }).model!)
    const { feed, tell } = backend()
    twin.start(feed)
    await settle()
    const cart = twin.state.entities.get('C1')!
    tell({ type: 'entity', entity: { id: 'C1', pose: { x: -5, z: 0, heading: 90, pace: 120 } } })
    for (let i = 0; i < 20; i++) (twin.step(0.1), twin.observe())
    // It has come to where it was last reported, and still goes.
    expect(cart).toMatchObject({ x: -5, moving: true, pace: 120 })
    expect(twin.findings.map((f) => f.id)).toEqual(['fast:C1'])
    expect(twin.state.events).toEqual([])
    tell({ type: 'entity', entity: { id: 'C1', pose: { x: -5, z: 0, heading: 90, pace: 0 } } })
    twin.step(0.1)
    expect(cart).toMatchObject({ moving: false, pace: 0 })
    twin.stop()
  })

  it('says which things have gone silent, by the time they were last heard of', async () => {
    const status = { value: "temp > 8 ? 'warm' : 'fine'", states: { warm: { label: 'Warm', tone: 'red' }, fine: { label: 'Fine', tone: 'green' } } }
    const twin = new Twin(readModel({ ...FILE, types: { ...FILE.types, sensor: { ...FILE.types.sensor, status } } }).model!)
    const { feed, tell, link } = backend()
    twin.start(feed)
    await settle()
    const [s1, s2, cart] = ['S1', 'S2', 'C1'].map((id) => twin.state.entities.get(id)!)
    expect(twin.silentFor(s1)).toBeNull()
    await vi.advanceTimersByTimeAsync(100_000)
    tell({ type: 'entity', entity: { id: 'S1', properties: { temp: 4 } } })
    await vi.advanceTimersByTimeAsync(50_000)
    expect(twin.silentFor(s1)).toBeNull()
    expect(twin.silentFor(s2)).toBeCloseTo(2.5)
    // Counted and listed with those of which nothing is known, not in the state it was last in.
    expect([s1, s2].map((e) => stateOf(twin, e))).toEqual(['fine', ''])
    // A type with no such limit says nothing of itself; with the link down the link is what is said.
    expect(twin.silentFor(cart)).toBeNull()
    link(false)
    expect(twin.silentFor(s2)).toBeNull()
    twin.stop()
  })

  it('goes on from what the backend’s own rules have seen, and does not begin to count when it opens', async () => {
    const rules = [{ id: 'warm', type: 'sensor', when: 'temp > 8', until: 'temp < 6', for: 360, severity: 'warning', text: '{id} is warm' }]
    const twin = new Twin(readModel({ ...FILE, rules }).model!)
    const { feed } = backend({ clock: 600, entities: [{ id: 'S1', properties: { temp: 9 } }, { id: 'S2', properties: { temp: 9 } }], watch: { 'warm:S1': { minutes: 400, told: true }, 'warm:S2': { minutes: 100, told: false } } })
    twin.start(feed)
    await settle()
    expect(twin.findings.map((f) => [f.id, twin.state.clock - f.since])).toEqual([['warm:S1', 400]])
    twin.stop()
  })

  it('goes on past midnight, where the backend’s clock starts again', async () => {
    const twin = new Twin(read())
    const { feed, tell } = backend({ clock: 1439 })
    twin.start(feed)
    await settle()
    tell({ type: 'clock', clock: 1 })
    expect(twin.state.clock).toBe(1441)
    twin.stop()
  })
})

describe('the figures of a place', () => {
  it('are those of what stands there; one always of the whole belongs to none', () => {
    const twin = new Twin(read())
    const places = Object.fromEntries(twin.model.kpis!.map((k) => [k.key, twin.placesWith(k)]))
    expect(places).toEqual({ warmest: ['A', 'B'], load: ['A'], all: [] })
  })
})

describe('the model to show', () => {
  it('takes a deployment’s names, and leaves out the places it has switched off with what stands there', () => {
    const model = fitted(read(), { A: { name: 'North', enabled: true }, B: { enabled: false } } as never)
    expect(model.places.map((p) => p.name)).toEqual(['North'])
    expect(model.entities.map((e) => e.id)).toEqual(['S1', 'C1'])
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(fitted(read(), { A: { enabled: false }, B: { enabled: false } } as never).places).toHaveLength(2)
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
  })

  it('says everything that is wrong with one that cannot be used', async () => {
    const wrong = { ...FILE, entities: [{ id: 'S1', type: 'sensr', place: 'A', at: [0, 0] }], rules: [{ ...FILE.rules[0], when: 'temp >' }] }
    const error = await findModel({ model: wrong, sites: {} } as never).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelError)
    expect((error as ModelError).problems.length).toBeGreaterThanOrEqual(2)
    expect((await findModel({ model: FILE, sites: {} } as never)).id).toBe('cold')
    expect((await findModel({ model: 'factory', sites: {} } as never)).id).toBe('factory')
  })
})
