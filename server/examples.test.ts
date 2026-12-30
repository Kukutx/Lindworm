import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Connector } from './sources'
import { testBroker } from './testBroker'
import { createGateway } from './twin'
import { readTwin, settingsProblems } from './twins'

const NODE = JSON.parse(readFileSync('server/fixtures/wyvern-env-node.json', 'utf8')) as [string, string][]
const LOGIN = { MQTT_USER: 'u', MQTT_PASSWORD: 'p' }

const open: (() => unknown)[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const close of open.splice(0).reverse()) await close()
})

describe('the examples', () => {
  it('are settings and models that read without a complaint', async () => {
    for (const name of readdirSync('examples')) {
      const { connectors = [], mappings = {} } = (await readTwin(`examples/${name}/gateway.json`)).settings
      expect(connectors.length + Object.keys(mappings).length, name).toBeGreaterThan(0)
    }
  })

  it('say how to do without a broker in a way that works', async () => {
    const said = /```json\n([^]*?)```/.exec(readFileSync('examples/wyvern/README.md', 'utf8'))![1]
    const settings = JSON.parse(said) as { connectors: Connector[] }
    expect(settingsProblems(settings)).toEqual([])
    const { model } = await readTwin('examples/wyvern/gateway.json')
    const [, state] = NODE.findLast(([topic]) => topic.endsWith('/state'))!
    vi.stubGlobal('fetch', async () => new Response(state))
    open.push(() => vi.unstubAllGlobals())
    const gateway = createGateway({ ...settings, model })
    open.push(() => gateway.close())
    await vi.waitFor(() => expect(gateway.things({ type: 'node' })).toMatchObject([{ id: 'living-room-a1b2c3', status: 'ok', values: { room: 'living-room', temperature: 21.5, version: '0.2.0' } }]))
  })
})

/** The flat of `examples/wyvern` behind a gateway, with nodes that say what the firmware says. */
async function home() {
  const broker = await testBroker()
  open.push(broker.close)
  const { model, settings } = await readTwin('examples/wyvern/gateway.json')
  const time = { t: Date.parse('2026-01-15T08:00:00') }
  const gateway = createGateway({ ...settings, connectors: settings.connectors!.map((c) => ({ ...c, url: broker.url })), model, env: LOGIN, now: () => time.t, log: () => {} })
  open.push(() => gateway.close())
  await vi.waitFor(() => expect(gateway.health()).toMatchObject({ connectors: [{ ok: true }] }))
  const said = (id: string, name: string) => NODE.map(([topic, payload]) => [topic.replaceAll('living-room-a1b2c3', id), payload.replaceAll('living-room-a1b2c3', id).replaceAll('Living room', name)] as const)
  return {
    broker,
    gateway,
    add: (id: string, name: string) => said(id, name).forEach(([topic, payload]) => broker.say(topic, payload, true)),
    state: (id: string, t: number | null, h: number | null, dew: number | null, more = {}) => broker.say(`wyvern/${id}/state`, JSON.stringify({ node: id, ok: t !== null, t, h, dew, p: 1013, rssi: -55, ...more }), true),
    thing: (id: string) => gateway.things({}).find((e) => e.id === id),
    alerts: () => gateway.overview().alerts.map((a) => `${a.rule} ${a.thing}`),
    /** Time goes by, as many minutes. */
    async wait(minutes: number) {
      for (let i = 0; i < minutes; i++) {
        time.t += 60_000
        gateway.step(60)
      }
    },
  }
}

describe('the flat with Wyvern nodes', () => {
  it('puts a node where its name says, in any of the languages, and the others aside', async () => {
    const { add, thing, broker, gateway } = await home()
    add('living-room-a1b2c3', 'Living room')
    add('a1b2c4', '卧室')
    add('camera-da-letto-a1b2c5', 'Camera da letto')
    add('a1b2c6', '阳台')
    add('env-node-a1b2c7', 'Env node')
    // Another make on the same broker is not taken for one.
    broker.say('homeassistant/sensor/lamp/power/config', JSON.stringify({ name: 'Power', state_topic: 'lamp', device: { identifiers: ['lamp'], model: 'Lamp' } }), true)
    broker.say('lamp', '4', true)
    await vi.waitFor(() => expect(thing('env-node-a1b2c7')?.values.temperature).toBe(21.5))
    expect(['living-room-a1b2c3', 'a1b2c4', 'camera-da-letto-a1b2c5', 'a1b2c6', 'env-node-a1b2c7'].map((id) => [thing(id)!.type, thing(id)!.values.room])).toEqual([['node', 'living-room'], ['node', 'bedroom'], ['node', 'bedroom'], ['outdoor', 'balcony'], ['node', 'unplaced']])
    expect(thing('lamp')).toBeUndefined()
    expect(thing('living-room-a1b2c3')).toMatchObject({ status: 'ok', values: { name: 'Living room', temperature: 21.5, humidity: 48, dew_point: 10, pressure: 1013, signal: -55, version: '0.2.0' } })
    expect(gateway.overview().kpis).toMatchObject([{ value: 21.5 }, { value: 48 }, { value: 5 }])
  })

  it('says what is wrong with a node, once it is more than its start', async () => {
    const { add, state, thing, alerts, wait, broker, gateway } = await home()
    const id = 'living-room-a1b2c3'
    add(id, 'Living room')
    await vi.waitFor(() => expect(thing(id)?.status).toBe('ok'))
    state(id, null, null, null)
    await vi.waitFor(() => expect(thing(id)?.status).toBe('mute'))
    await wait(1)
    expect(alerts()).toEqual([])
    await wait(2)
    expect(alerts()).toEqual([`mute ${id}`])
    broker.say(`wyvern/${id}/status`, 'offline', true)
    await vi.waitFor(() => expect(thing(id)?.status).toBe('offline'))
    await wait(2)
    expect(alerts()).toEqual([`offline ${id}`])
    expect(gateway.overview().events[0]).toMatchObject({ text: 'Living room is offline' })
    broker.say(`wyvern/${id}/status`, 'online', true)
    state(id, 21, 48, 9.6, { rssi: -85 })
    await vi.waitFor(() => expect(thing(id)?.status).toBe('ok'))
    await wait(31)
    expect(alerts()).toEqual([`signal ${id}`])
  })

  it('compares the air inside with that outside: when to open a window, and when a wall is wet enough for mould', async () => {
    const { add, state, thing, alerts, wait, gateway } = await home()
    add('bagno-a1b2c4', 'Bagno')
    state('bagno-a1b2c4', 21, 68, 14.9)
    await vi.waitFor(() => expect(thing('bagno-a1b2c4')?.values.humidity).toBe(68))
    // Without a node outside nothing can be said of either.
    await wait(400)
    expect(alerts()).toEqual([])
    add('balcone-a1b2c5', 'Balcone')
    state('balcone-a1b2c5', 0, 80, -3)
    await vi.waitFor(() => expect(thing('balcone-a1b2c5')?.values.temperature).toBe(0))
    await wait(16)
    expect(alerts()).toEqual(['air bagno-a1b2c4'])
    await wait(360)
    // The cold corner is at 0.7 × 21 = 14.7 °C: colder than the dew point, so water runs down it.
    expect(alerts().sort()).toEqual(['air bagno-a1b2c4', 'mould bagno-a1b2c4'])
    // A view that opens now is told how long, and does not wait another six hours.
    expect(gateway.snapshot().watch!['mould:bagno-a1b2c4']).toMatchObject({ told: true, minutes: expect.closeTo(376, -1) })
    // A close summer day: as damp outside.
    state('balcone-a1b2c5', 27, 70, 21)
    await vi.waitFor(() => expect(thing('balcone-a1b2c5')?.values.temperature).toBe(27))
    await wait(61)
    expect(alerts()).toEqual(['damp bagno-a1b2c4'])
    // Drier outside again: the one piece of advice does not stay beside the other.
    state('balcone-a1b2c5', 0, 80, -3)
    await vi.waitFor(() => expect(thing('balcone-a1b2c5')?.values.temperature).toBe(0))
    await wait(16)
    expect(alerts()).toEqual(['air bagno-a1b2c4'])
    state('bagno-a1b2c4', 21, 45, 8.6)
    await vi.waitFor(() => expect(thing('bagno-a1b2c4')?.values.humidity).toBe(45))
    await wait(1)
    expect(alerts()).toEqual([])
  })
})

describe('the hall where people and forklifts are followed', () => {
  /** What a camera system says of one moment: [number, kind, x, y away from the viewer]. */
  const moment = (seconds: number, ...tracks: [number, 'person' | 'forklift', number, number][]) => ({ wall_seconds: seconds, tracks: tracks.map(([id, kind, ...xy]) => ({ id, kind, xy, inferred: false })) })

  it('tells who comes too close, but not of the driver, and leaves a line when it is over', async () => {
    const { model, settings } = await readTwin('examples/tracking/gateway.json')
    const time = { t: Date.parse('2026-01-15T08:00:00') }
    const gateway = createGateway({ ...settings, model, now: () => time.t, log: () => {} })
    open.push(() => gateway.close())
    const closest: number[] = []
    // A forklift with its driver passes somebody who stands 2 m beside its way.
    for (let s = 0; s <= 12; s += 0.25) {
      time.t += 250
      expect(gateway.ingest(moment(s, [1, 'person', 0, 2], [2, 'forklift', -18 + 3 * s, 0], [3, 'person', -18 + 3 * s, 0.1]), 'tracks').refused).toEqual([])
      if (Number.isInteger(s)) gateway.step(1)
      closest.push(gateway.overview().alerts.filter((a) => a.rule === 'close').length)
    }
    expect([closest[0], Math.max(...closest), closest.at(-1)]).toEqual([0, 1, 0])
    expect(gateway.overview().events).toMatchObject([{ text: expect.stringMatching(/^#2 came within 1\.\d m of #1$/), thing: '#1' }])
    expect(gateway.things({ type: 'person' }).map((e) => e.status)).toEqual(['safe', 'riding'])
    expect(gateway.things({ type: 'truck' })).toMatchObject([{ status: 'driving', position: { x: 18, z: 0 } }])
    expect(gateway.overview().kpis.map((k) => k.value)).toEqual([2, 1, 0])
    // Away from the viewer is up the plan.
    expect(gateway.things({ type: 'person' })[0].position).toEqual({ x: 0, z: -2 })
    time.t += 7000
    gateway.ingest(moment(20), 'tracks')
    expect(gateway.things({ type: 'person' })).toEqual([])
  })

  it('has a script that plays a recording to it', async () => {
    const got: unknown[] = []
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', (part) => (body += part))
      req.on('end', () => (got.push([req.url, req.headers.authorization, JSON.parse(body)]), res.end('{}')))
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    open.push(() => server.close())
    const dir = mkdtempSync(join(tmpdir(), 'lindworm-play-'))
    // A journal may still be writing its last line there, which puts a file back: then once more.
    open.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }))
    const rows = [moment(5, [1, 'person', 0, 2]), moment(5.2)]
    const env = { ...process.env, LINDWORM_TELEMETRY: `http://127.0.0.1:${(server.address() as AddressInfo).port}/t`, LINDWORM_INGEST_TOKEN: 'k' }
    for (const [name, text] of [['lines.jsonl', rows.map((r) => JSON.stringify(r)).join('\n')], ['list.json', JSON.stringify(rows)]]) {
      writeFileSync(join(dir, name), text)
      got.length = 0
      await promisify(execFile)(process.execPath, ['examples/tracking/play.mjs', join(dir, name)], { env })
      expect(got, name).toEqual(rows.map((r) => ['/t', 'Bearer k', r]))
    }
  })
})
