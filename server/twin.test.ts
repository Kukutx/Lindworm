import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { appendFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readModel, type TwinModel } from '../src/twin/model'
import { Recorder } from '../src/twin/recorder'
import { createApi, ingestAllowed } from './api.ts'
import { createHandler, parseCors, serverOptions } from './http.ts'
import { listener } from './node.ts'
import { fileJournal } from './journal'
import type { SourceEvents, SourceKind } from './sources'
import { testBroker } from './testBroker'
import { createGateway, fillHeaders, type GatewayOptions, type JournalEntry } from './twin'
import { MODELS } from '../src/domains/model/builtIn'
import { readTwin, settingsProblems } from './twins'

const FILE = {
  id: 'plant',
  title: 'Plant',
  places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [20, 20] }],
  types: {
    tank: {
      label: 'Tank',
      size: [2, 2, 2],
      properties: { level: { label: 'Level', unit: '%', initial: 50, chart: true }, open: { label: 'Open', kind: 'flag', initial: true } },
      status: { value: "level > 90 ? 'full' : 'fine'", states: { full: { label: 'Full', tone: 'red', say: '{id} is full: {level | 0}' }, fine: { label: 'Fine', tone: 'green' } } },
      simulate: { level: 'min(100, level + 10 * dt)' },
      silent: 3,
      commands: { shut: { label: 'Shut', when: 'open', set: { open: 'false' } } },
    },
  },
  entities: [
    { id: 'T1', type: 'tank', place: 'A', at: [0, 0] },
    { id: 'T2', type: 'tank', place: 'A', at: [5, 0] },
  ],
  kpis: [{ key: 'level', label: 'Level', value: "avg('tank.level')" }],
}
const model = readModel(FILE).model as TwinModel
const NOON = new Date(2026, 3, 19, 12, 0, 0).getTime()

/** A gateway at a clock the test moves. */
function made(options: Partial<GatewayOptions> = {}, start = NOON) {
  const clock = { t: start }
  const said: string[] = []
  const gateway = createGateway({ model, simulate: false, now: () => clock.t, log: (line) => said.push(line), ...options })
  open.push(() => gateway.close())
  return { gateway, clock, said, pass: (minutes: number) => ((clock.t += minutes * 60_000), gateway.step(0.1)) }
}
const open: (() => void)[] = []
afterEach(() => {
  for (const close of open.splice(0).reverse()) close()
})
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'lindworm-twin-'))
  // A journal may still be writing its last line there, which puts a file back: then once more.
  open.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }))
  return dir
}

describe('a gateway', () => {
  it('passes on what changes, and only that', () => {
    const { gateway, pass } = made()
    expect(gateway.snapshot()).toMatchObject({ version: 'v2', clock: 720, entities: [], events: [] })
    gateway.poll()
    expect(gateway.ingest({ id: 'T1', properties: { level: 60 } })).toEqual({ taken: 1, refused: [] })
    expect(gateway.poll()).toMatchObject([{ type: 'entity', entity: { id: 'T1', properties: { level: 60 }, at: NOON } }])
    expect(gateway.poll()).toEqual([])
    pass(1)
    // The same figure again: nothing changed, but the sensor is still there.
    gateway.ingest([{ id: 'T1', properties: { level: 60 } }])
    const again = gateway.poll()
    expect(again.map((m) => m.type)).toEqual(['clock', 'entity'])
    expect(again[1]).toEqual({ type: 'entity', entity: { id: 'T1', at: NOON + 60_000 }, seq: again[1].seq })
    // A view that comes now gets what has been reported, and not what only the model says.
    expect(gateway.snapshot().entities.map((e) => e.id)).toEqual(['T1'])
    expect(gateway.snapshot().seq).toBe(again[1].seq)
  })

  it('finds after a restart what lasted no longer than a few seconds', () => {
    const { model: lamps } = readModel({ ...FILE, rules: [{ id: 'full', type: 'tank', when: 'level > 90', severity: 'warning', text: '{id} is full' }] })
    const entries: JournalEntry[] = [10, 95].map((level, i) => ({ t: NOON + i * 1000, reports: [{ id: 'T1', properties: { level } }] }))
    const { gateway } = made({ model: lamps as TwinModel, journal: { write: () => {}, read: () => entries } }, NOON + 2000)
    expect(gateway.overview().alerts.map((a) => a.text)).toEqual(['T1 is full'])
    expect(Object.keys(gateway.snapshot().watch!)).toEqual(['full:T1'])
  })

  it('sees at once what one thing does to another, and an area it was never told of', () => {
    const hall = readModel({
      id: 'hall',
      title: 'Hall',
      places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [40, 40] }],
      types: {
        person: {
          label: 'Person',
          size: [0.5, 1.8, 0.5],
          status: { value: "distance('truck') < 2 ? 'close' : 'safe'", states: { safe: { label: 'Safe', tone: 'green' }, close: { label: 'Too close', tone: 'red', say: "{id} is {distance('truck') | 1} m from {nearest('truck')}" } } },
        },
        truck: { label: 'Truck', size: [1, 2, 3], speed: '100' },
        crossing: { label: 'Crossing', size: [6, 0.1, 6] },
      },
      entities: [{ id: 'X', type: 'crossing', place: 'A', at: [0, 0] }],
      rules: [
        { id: 'close', type: 'person', when: "distance('truck') < 2", severity: 'critical', text: "{id} is too close to {nearest('truck')}" },
        { id: 'taken', type: 'crossing', when: "inside('person') > 0", severity: 'info', text: 'Someone is on {id}' },
      ],
    }).model as TwinModel
    const { gateway, pass } = made({ model: hall })
    gateway.ingest([
      { id: 'P', type: 'person', place: 'A', pose: { x: 0, z: 0 } },
      { id: 'T', type: 'truck', place: 'A', pose: { x: 9, z: 0 } },
    ])
    pass(1 / 60)
    expect(gateway.overview().alerts.map((a) => a.text)).toEqual(['Someone is on X'])
    // The person stands still and says nothing: it is the truck that comes, its longer side ahead.
    gateway.ingest({ id: 'T', pose: { x: 2, z: 0 } })
    expect(gateway.overview().events).toMatchObject([{ text: 'P is 0.3 m from T', thing: 'P' }])
    pass(1 / 60)
    expect(gateway.overview().alerts.map((a) => a.text)).toEqual(['P is too close to T', 'Someone is on X'])
    gateway.ingest({ id: 'T', pose: { x: 9, z: 0 } })
    pass(1 / 60)
    // The alert has gone with its cause; the line in the feed says that it was so.
    expect(gateway.overview()).toMatchObject({ alerts: [{ rule: 'taken' }], events: [{ thing: 'P' }] })
    // Both go on at once, the one to where the other was: they never met.
    gateway.ingest([{ id: 'P', pose: { x: 9, z: 0 } }, { id: 'T', pose: { x: 18, z: 0 } }])
    expect(gateway.overview().events).toHaveLength(1)
  })

  /** A camera system's frames: people and trucks by where they are, and nothing else. */
  const yard = () => {
    const { model } = readModel({
      id: 'yard',
      title: 'Yard',
      places: [{ id: 'A', name: 'Yard', origin: [0, 0], size: [40, 40] }],
      types: { truck: { label: 'Truck', size: [1, 2, 3], speed: '100', status: { value: "moving ? 'driving' : 'standing'", states: { driving: { label: 'Driving', tone: 'green' }, standing: { label: 'Standing', tone: 'grey' } } } } },
      entities: [{ id: 'T-0', type: 'truck', place: 'A', at: [9, 9] }],
    })
    return model as TwinModel
  }
  const FRAMES = { items: 'tracks', id: 'id', prefix: 'T-', type: 'truck', place: 'A', pose: { x: 'xy.0', z: 'xy.1' }, forget: 2 }
  const frame = (...tracks: [number, number, number][]) => ({ tracks: tracks.map(([id, x, z]) => ({ id, xy: [x, z] })) })

  it('works out from the positions how fast a thing goes and which way, and when it stands', () => {
    const { gateway, clock } = made({ model: yard(), mappings: { cameras: FRAMES } })
    const told = () => {
      const { pose } = gateway.snapshot().entities.find((e) => e.id === 'T-1')!
      return [Math.round(pose!.pace! / 20) * 20, Math.round(pose!.heading!), gateway.things({ type: 'truck', status: 'driving' }).length]
    }
    const go = (seconds: number, x: (s: number) => number) => {
      for (let s = 0; s < seconds; s += 0.2) {
        // A few centimetres off, one way and the other.
        gateway.ingest(frame([1, x(s) + (Math.round(s * 5) % 2 ? 0.05 : -0.05), 0]), 'cameras')
        clock.t += 200
      }
      gateway.step(0.1)
    }
    go(5, () => 0)
    expect(told()).toEqual([0, 0, 0])
    go(5, (s) => 2 * s)
    expect(told()).toEqual([120, 90, 1])
    go(5, () => 10)
    expect(told()).toEqual([0, 90, 0])
    // It drives on and nothing more is heard of it: after a while nobody can say that it still does.
    go(5, (s) => 10 - 2 * s)
    expect(told()).toEqual([120, -90, 1])
    clock.t += 11_000
    gateway.step(0.1)
    expect(told()).toEqual([0, -90, 0])
  })

  it('forgets what a system no longer names, once it has been away for so long', () => {
    const { gateway, clock } = made({ model: yard(), mappings: { cameras: FRAMES, other: { ...FRAMES, prefix: 'O-' } } })
    const there = () => gateway.things({}).map((e) => e.id)
    const say = (seconds: number, body: unknown, mapping = 'cameras') => {
      clock.t += seconds * 1000
      gateway.ingest(body, mapping)
      return there()
    }
    say(0, frame([0, 1, 1], [1, 5, 5], [2, 7, 7]))
    say(0, frame([1, 0, 0]), 'other')
    // One frame without it is not the end of it.
    expect(say(1, frame([1, 5, 5]))).toEqual(['T-0', 'T-1', 'T-2', 'O-1'])
    // An error says nothing of what is there, however late it comes.
    expect(say(9, { error: 'busy' })).toEqual(['T-0', 'T-1', 'T-2', 'O-1'])
    gateway.poll()
    // What the model lists stays, and so does what another tells of.
    expect(say(0, frame([1, 5, 5]))).toEqual(['T-0', 'T-1', 'O-1'])
    expect(gateway.poll()).toContainEqual(expect.objectContaining({ type: 'gone', id: 'T-2' }))
    // Nobody there at all is news as well.
    expect(say(3, frame())).toEqual(['T-0', 'O-1'])
    expect(say(1, frame([2, 7, 7]))).toEqual(['T-0', 'O-1', 'T-2'])
  })

  it('tells a list that is the whole message from an answer that is none', () => {
    const { items: _, ...rest } = FRAMES
    const { gateway, clock } = made({ model: yard(), mappings: { cameras: { ...rest, forget: 0 } } })
    const say = (body: unknown) => {
      clock.t += 1000
      gateway.ingest(body, 'cameras')
      return gateway.things({}).map((e) => e.id)
    }
    expect(say(frame([1, 5, 5]).tracks)).toEqual(['T-0', 'T-1'])
    for (const odd of [{ error: 'busy' }, null, 'busy']) expect(say(odd)).toEqual(['T-0', 'T-1'])
    // One message each, too, says who is there.
    expect(say(frame([2, 5, 5]).tracks[0])).toEqual(['T-0', 'T-2'])
    expect(say([])).toEqual(['T-0'])
  })

  it('knows after a restart whose things are to be forgotten', () => {
    const dir = temp()
    const start = (t: number) => made({ model: yard(), mappings: { cameras: FRAMES }, journal: fileJournal(dir, 'yard', 1, { now: () => t }) }, t)
    const lines: JournalEntry[] = []
    const first = made({ model: yard(), mappings: { cameras: FRAMES }, journal: { write: (entry) => void lines.push(entry), read: () => [] } })
    first.gateway.ingest(frame([1, 5, 5], [2, 7, 7]), 'cameras')
    writeFileSync(join(dir, 'yard-2026-04-19.jsonl'), `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`)
    const { gateway, clock } = start(NOON + 60_000)
    gateway.ingest(frame([1, 5, 5]), 'cameras')
    // It has only just begun to listen.
    expect(gateway.things({}).map((e) => e.id)).toEqual(['T-0', 'T-1', 'T-2'])
    clock.t += 2500
    gateway.ingest(frame([1, 5, 5]), 'cameras')
    expect(gateway.things({}).map((e) => e.id)).toEqual(['T-0', 'T-1'])
  })

  it('has room for so many things and no more', () => {
    const { gateway } = made({ model: yard(), mappings: { cameras: FRAMES } })
    const many = (from: number) => frame(...Array.from({ length: 5000 }, (_, i): [number, number, number] => [from + i, 0, 0]))
    expect(gateway.ingest(many(1), 'cameras')).toMatchObject({ taken: 4999, refused: ['T-5000: there are 5000 things already'] })
  })

  it('passes on the storey a thing is on, and brings what stands at another thing to it', () => {
    const { model: tall } = readModel({
      ...FILE,
      places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [20, 20], floors: [{ id: 'G', name: 'Ground', y: 0 }, { id: '1', name: 'First', y: 4 }] }],
      types: { ...FILE.types, crew: { label: 'Crew', size: [1, 2, 1], stands: 'at', properties: { at: { label: 'At', kind: 'ref' } } } },
      entities: [{ id: 'T1', type: 'tank', place: 'A', floor: '1', at: [5, 0] }, { id: 'C1', type: 'crew', place: 'A', floor: 'G', at: [0, 0] }],
    })
    const { gateway, pass } = made({ model: tall! })
    gateway.ingest([{ id: 'T1', floor: 'G' }, { id: 'C1', pose: { x: 2, z: 2 } }])
    const floors = () => gateway.poll().flatMap((m) => (m.type === 'entity' ? [[m.entity.id, m.entity.floor]] : []))
    expect(floors()).toEqual([['T1', 'G'], ['C1', 'G']])
    gateway.ingest([{ id: 'T1', floor: '1' }, { id: 'C1', properties: { at: 'T1' } }])
    pass(1)
    expect(floors()).toContainEqual(['C1', '1'])
    expect(gateway.snapshot().entities.find((e) => e.id === 'C1')).toMatchObject({ floor: '1', place: 'A' })
    // Said of none as well: a view that comes now has the one its model file starts with.
    gateway.ingest({ id: 'T1', floor: null })
    expect(gateway.snapshot().entities.find((e) => e.id === 'T1')).toHaveProperty('floor', null)
  })

  it('says once in the feed what a status says of itself, and does not send it to a view twice', () => {
    const { gateway } = made()
    // The first report says how it is; what it was before nobody knows.
    gateway.ingest({ id: 'T1', properties: { level: 20 } })
    gateway.ingest({ id: 'T1', properties: { level: 95 } })
    expect(gateway.snapshot().events).toEqual([])
    gateway.ingest({ id: 'T1', properties: { level: 96 } })
    const events = gateway.poll().filter((m) => m.type === 'event')
    expect(events).toMatchObject([{ event: { text: '{id} is full: {level | 0}', params: { id: 'T1', 'level | 0': '95' }, tone: 'red', entity: 'T1' } }])
    expect(gateway.snapshot().events).toHaveLength(1)
    gateway.ingest({ type: 'event', event: { text: 'Inspection at 3', entity: 'T2' } })
    expect(gateway.poll().filter((m) => m.type === 'event')).toMatchObject([{ event: { text: 'Inspection at 3', entity: 'T2' } }])
  })

  it('takes what is sound in a report and says what is not', () => {
    const { gateway } = made()
    const { taken, refused } = gateway.ingest([{ id: 'T1', properties: { level: 'high' } }, { id: 'T2', properties: { level: Infinity } }, { id: 'X' }, { id: 'Y', type: 'pump' }, 'T1', { id: 'T3', type: 'tank', place: 'A', pose: { x: 1, z: 2 } }, { type: 'gone', id: 'nobody' }])
    expect(taken).toBe(2)
    expect(refused).toHaveLength(5)
    expect(refused.join('\n')).toMatch(/report 2: "properties.level" is a number/)
    gateway.poll()
    gateway.ingest({ type: 'gone', id: 'T3' })
    expect(gateway.poll()).toMatchObject([{ type: 'gone', id: 'T3' }])
    // One only a report spoke of is just not there; that one the model lists is gone has to be said.
    expect(gateway.snapshot()).not.toHaveProperty('gone')
    gateway.ingest({ type: 'gone', id: 'T1' })
    expect(gateway.snapshot().gone).toEqual(['T1'])
  })

  it('reads a system’s own words by a mapping', () => {
    const { gateway } = made({ mappings: { scada: { items: 'tags', id: '$key', prefix: 'T', properties: { level: { path: 'pct', scale: 100 } } } } })
    expect(gateway.ingest({ tags: { 1: { pct: 0.42 }, 2: { pct: 0.5 } } }, 'scada')).toEqual({ taken: 2, refused: [] })
    expect(gateway.snapshot().entities.map((e) => e.properties!.level)).toEqual([42, 50])
    expect(gateway.ingest({ other: 1 }, 'scada').refused).toEqual(['the mapping "scada" finds nothing in this'])
    expect(gateway.ingest({}, 'constructor').refused).toEqual(['there is no mapping "constructor"'])
  })

  it('keeps the past as a recording, with the readings behind the charts', () => {
    const { gateway, pass } = made()
    for (let i = 0; i < 20; i++) {
      gateway.ingest({ id: 'T1', properties: { level: 50 + i } })
      pass(1)
    }
    const file = JSON.parse([...gateway.history()].join(''))
    const recorder = Recorder.open(file, 'plant')
    // A moment is taken every half a minute: what is reported at 12:10 is in the one after.
    const was = recorder.at(731)!.state as { state: { entities: Record<string, { properties: { level: number } }> } }
    expect(was.state.entities.T1.properties.level).toBe(60)
    expect(file.past['T1.level'].length).toBeGreaterThan(3)
    expect(file.past['kpi:level@*'].length).toBeGreaterThan(3)
  })

  it('finds its state and its past again after a restart, over midnight too', () => {
    const dir = temp()
    const late = new Date(2026, 3, 19, 23, 50).getTime()
    const clock = { t: late }
    const journal = () => fileJournal(dir, 'plant', 1, { now: () => clock.t })
    const kept: JournalEntry[] = []
    const first = made({ journal: { write: (entry) => kept.push(entry), read: () => [] } }, late)
    for (let i = 0; i < 20; i++) {
      first.gateway.ingest({ id: 'T1', properties: { level: i } })
      first.pass(1)
    }
    // Written as the file journal writes them; the last one cut off with the power.
    for (const entry of kept) appendFileSync(join(dir, `plant-2026-04-${entry.t >= new Date(2026, 3, 20).getTime() ? 20 : 19}.jsonl`), `${JSON.stringify(entry)}\n`)
    appendFileSync(join(dir, 'plant-2026-04-20.jsonl'), '{"t":17')
    expect(readdirSync(dir)).toHaveLength(2)
    clock.t = late + 25 * 60_000
    const second = made({ journal: journal() }, clock.t)
    expect(second.gateway.snapshot().entities).toMatchObject([{ id: 'T1', properties: { level: 19 }, at: late + 19 * 60_000 }])
    expect(second.gateway.snapshot().clock).toBe(15)
    const recorder = Recorder.open(JSON.parse([...second.gateway.history()].join('')), 'plant')
    expect(recorder.span!.from).toBe(1430)
    expect(recorder.span!.to).toBeGreaterThanOrEqual(1449)
  })

  it('is done closing once the last report is on the disk, and starts after a line that was cut off', async () => {
    const dir = temp()
    writeFileSync(join(dir, 'plant-2026-04-19.jsonl'), '{"t":17')
    const journal = () => fileJournal(dir, 'plant', 1, { now: () => NOON })
    const { gateway } = made({ journal: journal() })
    for (let i = 0; i < 300; i++) gateway.ingest({ id: 'T1', properties: { level: i / 10 } })
    await gateway.close()
    expect([...journal().read()]).toHaveLength(300)
  })

  it('writes what it takes in to a file a day', async () => {
    const dir = temp()
    const { gateway } = made({ journal: fileJournal(dir, 'plant', 1, { now: () => NOON }) })
    gateway.ingest({ id: 'T1', properties: { level: 7 } })
    await vi.waitFor(() => expect([...fileJournal(dir, 'plant', 1, { now: () => NOON }).read()]).toEqual([{ t: NOON, reports: [{ id: 'T1', properties: { level: 7 } }] }]))
    expect(readdirSync(dir)).toEqual(['plant-2026-04-19.jsonl'])
  })

  it('runs a demo by the model’s formulas where nothing is connected, and says that it is one', async () => {
    const { gateway, clock } = made({ simulate: undefined })
    expect(gateway.health()).toMatchObject({ simulated: true })
    expect(gateway.snapshot().entities).toHaveLength(2)
    gateway.poll()
    gateway.step(1)
    expect(gateway.poll().filter((m) => m.type === 'entity')).toHaveLength(2)
    expect(await gateway.command({ type: 'command', entity: 'T1', command: 'shut' })).toEqual({ ok: true })
    expect(await gateway.command({ type: 'command', entity: 'T1', command: 'shut' })).toEqual({ ok: false, reason: 'invalid_state' })
    expect(gateway.ingest({ id: 'T1', properties: { level: 1 } }).taken).toBe(0)
    for (let i = 0; i < 60; i++) gateway.step(1)
    gateway.poll()
    expect(gateway.poll().filter((m) => m.type === 'entity')).toEqual([])
    // Full and staying so: told now and then all the same, or a view would take them for silent.
    clock.t += 61_000
    expect(gateway.poll().filter((m) => m.type === 'entity')).toHaveLength(2)
  })
})

/** A server of somebody else's. */
async function other(answer: (req: IncomingMessage, body: string) => [number, unknown]) {
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk)).on('end', () => {
      const [status, value] = answer(req, body)
      res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 302 ? { Location: String(value) } : {}) }).end(JSON.stringify(value))
    })
  })
  return listen(server)
}
async function listen(server: Server) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

describe('a gateway to other systems', () => {
  it('asks an API with its key, and says when it stops answering and when it answers again', async () => {
    let up = true
    const keys: unknown[] = []
    const url = await other((req) => (keys.push(req.headers['x-key']), up ? [200, { machines: [{ no: 1, fill: '33' }] }] : [500, {}]))
    const { gateway, said } = made({ env: { PLANT_KEY: 'k1' }, connectors: [{ name: 'MES', url, every: 3600, headers: { 'X-Key': '$PLANT_KEY' }, mapping: { items: 'machines', id: 'no', prefix: 'T', properties: { level: { path: 'fill', scale: 1 } } } }] })
    await vi.waitFor(() => expect(gateway.health()).toMatchObject({ reported: 1, simulated: false, connectors: [{ name: 'MES', ok: true }] }))
    expect(gateway.snapshot().entities[0].properties!.level).toBe(33)
    expect(keys[0]).toBe('k1')
    up = false
    await gateway.ask()
    await gateway.ask()
    expect(said).toEqual(['[lindworm] MES: it answered 500'])
    up = true
    await gateway.ask()
    expect(said.at(-1)).toContain('answering again')
    expect(() => fillHeaders({ A: '$NOT_THERE' }, {})).toThrow(/NOT_THERE/)
  })

  it('hears a system over a WebSocket, and connects again by itself', async () => {
    // The standard's WebSocket, as the runtime has it, stood in for.
    const sockets: FakeSocket[] = []
    class FakeSocket {
      onopen?: () => void
      onmessage?: (e: { data: unknown }) => void
      onclose?: (e: { code: number; reason: string }) => void
      sent: string[] = []
      constructor() {
        sockets.push(this)
      }
      send(line: string) {
        this.sent.push(line)
      }
      close() {}
    }
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.useFakeTimers()
    open.push(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
    const { gateway, said } = made({ env: { KEY: 'k"1\\' }, connectors: [{ kind: 'websocket', name: 'live', url: 'wss://b.example', hello: { auth: '$KEY' }, mapping: { id: 'no', prefix: 'T', properties: { level: 'fill' } } }] })
    sockets[0].onopen!()
    expect(sockets[0].sent.map((line) => JSON.parse(line))).toEqual([{ auth: 'k"1\\' }])
    sockets[0].onmessage!({ data: '{"no":1,"fill":44}' })
    sockets[0].onmessage!({ data: new TextEncoder().encode('{"no":2,"fill":45}').buffer })
    expect(gateway.snapshot().entities.map((e) => e.properties!.level)).toEqual([44, 45])
    sockets[0].onclose!({ code: 1006, reason: '' })
    expect(gateway.health()).toMatchObject({ connectors: [{ name: 'live', ok: false }] })
    expect(said).toEqual(['[lindworm] live: the connection closed (1006)'])
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
    // Refused again: it waits longer.
    sockets[1].onclose!({ code: 1006, reason: '' })
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(3)
  })

  it('hears the topics of an MQTT broker', async () => {
    const broker = await testBroker()
    open.push(broker.close)
    const { gateway } = made({ env: { P: 'pw' }, connectors: [{ kind: 'mqtt', name: 'broker', url: broker.url, topics: ['plant/+/level'], username: 'u', password: '$P', mapping: { id: '$topic.1', properties: { level: 'value' } } }] })
    await vi.waitFor(() => expect(gateway.health()).toMatchObject({ connectors: [{ name: 'broker', ok: true }] }))
    expect(broker.asked).toEqual({ username: 'u', password: 'pw', topics: ['plant/+/level'] })
    broker.say('plant/T1/level', '61.5')
    broker.say('plant/T2/level', '{"value":62}')
    await vi.waitFor(() => expect(gateway.snapshot().entities.map((e) => e.properties!.level)).toEqual([61.5, 62]))
  })

  it('hears a kind of system it has never heard of, once somebody brings it', () => {
    let on: SourceEvents | undefined
    const stop = vi.fn()
    const kind: SourceKind = { settings: ['node'], problems: () => [], open: (connector, { fill }) => ({ start: (events) => ((on = events), expect(fill({ a: '$K' }).a + String(connector.node)).toBe('k-7')), stop }) }
    const { gateway } = made({ env: { K: 'k' }, sources: { opcua: kind }, connectors: [{ kind: 'opcua', url: 'opc.tcp://plc', node: '-7', mapping: { id: 'n', properties: { level: 'v' } } }] })
    on!.up()
    on!.message({ n: 'T1', v: 3 })
    expect(gateway.snapshot().entities).toMatchObject([{ id: 'T1', properties: { level: 3 } }])
    gateway.close()
    expect(stop).toHaveBeenCalled()
    expect(() => made({ connectors: [{ kind: 'opcua', url: 'x', mapping: { id: 'n' } }] })).toThrow(/opcua/)
  })

  it('follows no redirect: not with a key, and not to a page that answers a command with 200', async () => {
    const led: unknown[] = []
    const elsewhere = await other((req) => (led.push(req.headers['x-key']), [200, []]))
    const url = await other(() => [302, elsewhere])
    const { gateway, said } = made({ env: { PLANT_KEY: 'k1' }, commands: { url, headers: { 'X-Key': '$PLANT_KEY' } }, connectors: [{ name: 'MES', url, every: 3600, headers: { 'X-Key': '$PLANT_KEY' }, mapping: { id: 'no' } }] })
    await vi.waitFor(() => expect(said).toEqual(['[lindworm] MES: it answered 302']))
    expect(await gateway.command({ type: 'command', entity: 'T1', command: 'shut' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(led).toEqual([])
  })

  it('passes a command on to what can carry it out, and claims nothing without one', async () => {
    const got: string[] = []
    let answer = 200
    const url = await other((_, body) => (got.push(body), [answer, {}]))
    const shut = { type: 'command', entity: 'T1', command: 'shut' }
    expect(await made().gateway.command(shut)).toEqual({ ok: false, reason: 'forbidden' })
    const { gateway } = made({ commands: { url } })
    expect(await gateway.command(shut)).toEqual({ ok: true })
    expect(JSON.parse(got[0])).toEqual({ model: 'plant', entity: 'T1', type: 'tank', command: 'shut' })
    // It is open until a report says that it is shut.
    expect(gateway.snapshot().entities).toEqual([])
    answer = 409
    expect(await gateway.command(shut)).toEqual({ ok: false, reason: 'invalid_state' })
    // One that breaks down has not said no.
    answer = 500
    expect(await gateway.command(shut)).toEqual({ ok: false, reason: 'unavailable' })
    // What the model rules out goes nowhere.
    gateway.ingest({ id: 'T1', properties: { open: false } })
    expect(await gateway.command(shut)).toEqual({ ok: false, reason: 'invalid_state' })
    expect(await gateway.command({ type: 'command', entity: 'T9', command: 'shut' })).toEqual({ ok: false, reason: 'not_found' })
    expect(got).toHaveLength(3)
    // What it is told goes along, once it is what the model asks for.
    answer = 200
    const told = made({ commands: { url }, model: readModel({ ...FILE, types: { tank: { ...FILE.types.tank, commands: { fill: { label: 'Fill', inputs: { to: { label: 'To', max: 80 } }, set: { level: 'input.to' } } } } } }).model! }).gateway
    expect(await told.command({ type: 'command', entity: 'T1', command: 'fill', inputs: { to: 81 } })).toEqual({ ok: false, reason: 'invalid' })
    expect(await told.command({ type: 'command', entity: 'T1', command: 'fill', inputs: { to: 70 } })).toEqual({ ok: true })
    expect(JSON.parse(got.at(-1)!)).toEqual({ model: 'plant', entity: 'T1', type: 'tank', command: 'fill', inputs: { to: 70 } })
    const nowhere = made({ commands: { url: 'http://127.0.0.1:1/' } })
    expect(await nowhere.gateway.command(shut)).toEqual({ ok: false, reason: 'unavailable' })
  })
})

describe('over HTTP', () => {
  async function served(ingestToken?: string) {
    const { gateway } = made({ mappings: { flat: { id: 'tag', properties: { level: 'v' } } } })
    const api = createApi(() => gateway, { ingestToken })
    open.push(() => api.close())
    const base = await listen(createServer(listener(createHandler({ api: null, twins: new Map([['plant', api]]), cors: parseCors(undefined) }))))
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
    return { base, post }
  }

  it('serves each model at its own address', async () => {
    const { base, post } = await served()
    expect(await (await post('/api/v2/plant/telemetry', [{ id: 'T1', properties: { level: 12 } }])).json()).toEqual({ ok: true, taken: 1 })
    expect(await (await post('/api/v2/plant/telemetry?mapping=flat', { tag: 'T2', v: 13 })).json()).toEqual({ ok: true, taken: 1 })
    const snapshot = await (await fetch(`${base}/api/v2/plant/snapshot`)).json()
    expect(snapshot.entities.map((e: { properties: { level: number } }) => e.properties.level)).toEqual([12, 13])
    expect(await (await fetch(`${base}/api/v2/plant/history`)).json()).toMatchObject({ lindworm: 'recording', domain: 'plant' })
    const bad = await post('/api/v2/plant/telemetry', { id: 'nobody' })
    expect([bad.status, (await bad.json()).refused.length]).toEqual([400, 1])
    for (const path of ['/api/v2/other/snapshot', '/api/v2', '/api/v2/plant', '/api/v1/snapshot', '/api/v2/plant/x']) expect((await fetch(`${base}${path}`)).status, path).toBe(404)
  })

  it('takes telemetry from whoever has the token, and never from a page elsewhere', async () => {
    const { post } = await served('s3cret')
    const report = { id: 'T1', properties: { level: 1 } }
    expect((await post('/api/v2/plant/telemetry', report)).status).toBe(401)
    expect((await post('/api/v2/plant/telemetry', report, { Authorization: 'Bearer nope' })).status).toBe(401)
    expect((await post('/api/v2/plant/telemetry', report, { Authorization: 'Bearer s3cret' })).status).toBe(200)
    expect((await post('/api/v2/plant/telemetry', report, { Authorization: 'Bearer s3cret', Origin: 'https://elsewhere.example' })).status).toBe(403)
    const from = (remoteAddress: string) => ingestAllowed(new Headers(), { address: remoteAddress }, undefined)
    expect(await Promise.all(['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.0.0.8', '::ffff:10.0.0.8'].map(from))).toEqual([true, true, true, false, false])
  })
})

describe('what to serve', () => {
  it('is read from the command line, or from the environment', () => {
    expect(serverOptions(['node', 'x', '--twin', 'factory', '--twin', 'a.json'], {}).twins).toEqual(['factory', 'a.json'])
    expect(serverOptions(['node', 'x'], { LINDWORM_TWINS: 'factory, b.json', LINDWORM_DATA: '/data', LINDWORM_INGEST_TOKEN: 't' })).toMatchObject({ twins: ['factory', 'b.json'], dataDir: '/data', ingestToken: 't' })
    expect(serverOptions(['node', 'x'], {})).toMatchObject({ twins: [], dataDir: null, ingestToken: undefined })
  })

  it('names what is wrong with a source by its kind, and one of a kind of its own is known once it is brought', () => {
    const of = (connector: Record<string, unknown>, more?: Parameters<typeof settingsProblems>[1]) => settingsProblems({ connectors: [{ mapping: { id: 'x' }, ...connector }] }, more)
    expect(of({ kind: 'mqtt', url: 'mqtts://b.example', topics: ['a/+'], username: '$U', password: '$P', qos: 1 })).toEqual([])
    expect(of({ kind: 'websocket', url: 'wss://b.example/live', hello: { subscribe: 'all' } })).toEqual([])
    expect(of({ kind: 'mqtt', url: 'http://b.example', qos: 3 }).join()).toMatch(/url.*topics.*qos/)
    expect(of({ kind: 'websocket', url: 'wss://b.example', headers: {}, every: 3 }).join()).toMatch(/headers|every/)
    expect(of({ kind: 'opcua', url: 'opc.tcp://plc' }).join()).toMatch(/kind: expected http, websocket, mqtt, homeassistant/)
    expect(of({ kind: 'opcua', url: 'opc.tcp://plc', node: 'x' }, { opcua: { settings: ['node'], problems: () => [], open: () => ({ start() {}, stop() {} }) } })).toEqual([])
  })

  it('is a model of the build, a model file, or settings beside one', async () => {
    for (const name of Object.keys(MODELS)) expect((await readTwin(name)).model.id).toBe(name)
    const dir = temp()
    writeFileSync(join(dir, 'plant.json'), JSON.stringify(FILE))
    writeFileSync(join(dir, 'gateway.json'), JSON.stringify({ model: 'plant.json', mappings: { a: { id: 'x' } } }))
    expect((await readTwin(join(dir, 'plant.json'))).settings).toEqual({})
    expect(await readTwin(join(dir, 'gateway.json'))).toMatchObject({ model: { id: 'plant' }, settings: { mappings: { a: { id: 'x' } } } })
    writeFileSync(join(dir, 'wrong.json'), JSON.stringify({ ...FILE, title: '' }))
    writeFileSync(join(dir, 'torn.json'), '{')
    await expect(readTwin(join(dir, 'wrong.json'))).rejects.toThrow(/title/)
    await expect(readTwin(join(dir, 'torn.json'))).rejects.toThrow(/not JSON/)
    await expect(readTwin('nothing')).rejects.toThrow(/no file/)
    expect(settingsProblems({ connectors: [{ url: 'ftp://x', every: 0, mapping: { items: 'a', props: {} } }], conectors: [], commands: {}, simulate: 'yes' })).toHaveLength(6)
  })
})
