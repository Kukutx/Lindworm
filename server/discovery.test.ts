import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readModel } from '../src/twin/model'
import { Discovery, readTemplate, type DeviceMessage } from './discovery'
import { testBroker } from './testBroker'
import { createGateway } from './twin'
import { settingsProblems } from './twins'

/** What a node of Wyvern's (github.com/Kukutx/Wyvern, projects/env-node) publishes in its first seconds: its own firmware, run on a computer against a broker. */
const NODE = JSON.parse(readFileSync('server/fixtures/wyvern-env-node.json', 'utf8')) as [string, string][]
const ID = 'living-room-a1b2c3'

const open: (() => unknown)[] = []
afterEach(async () => {
  for (const close of open.splice(0).reverse()) await close()
})

/** Says something, and gives the last word on each device. */
function hearing(said: string[] = []) {
  const found = new Discovery(undefined, (line) => said.push(line))
  const say = (topic: string, payload: unknown) => found.hear(topic, typeof payload === 'string' ? payload : JSON.stringify(payload))
  return { found, say, said }
}

describe('devices that describe themselves', () => {
  it('are known from what their own firmware says, whatever comes first', () => {
    for (const order of [NODE, [...NODE.slice(0, -2)].reverse().concat(NODE.slice(-2))]) {
      const { found, say } = hearing()
      const told: DeviceMessage[] = []
      const kept = new Map<string, string>()
      for (const [topic, payload] of order) {
        kept.set(topic, payload)
        const heard = found.hear(topic, payload)
        told.push(...heard.devices)
        // The broker sends what it has kept to who starts listening.
        for (const t of heard.listen) if (kept.has(t)) told.push(...say(t, kept.get(t)).devices)
      }
      expect(told.at(-1)).toEqual({
        id: ID, name: 'Living room', slug: 'living-room', model: 'Wyvern env-node', manufacturer: 'Wyvern', version: '0.2.0', online: true,
        values: { temperature: 21.5, humidity: 48, pressure: 1013, dew_point: 10, wi_fi_signal: -55 },
      })
      expect(found.command(ID, 'identify', null)).toEqual({ topic: `wyvern/${ID}/identify`, payload: 'PRESS', qos: 1, retain: false })
      // Gone, by the broker's word: its last figures are not what is so now.
      expect(say(`wyvern/${ID}/status`, 'offline').devices).toMatchObject([{ online: false, values: { temperature: null } }])
      expect(found.command(ID, 'identify', null)).toEqual({ refused: 'unavailable' })
    }
  })

  it('are told of only once it is known whether they are there', () => {
    const { say } = hearing()
    const config = { name: 'T', state_topic: 'a/t', availability_topic: 'a/up', device: { identifiers: 'a' } }
    expect(say('homeassistant/sensor/a/t/config', config)).toEqual({ devices: [], listen: ['a/up', 'a/t'], leave: [] })
    // The broker has kept it, for as long as the device may have been gone.
    expect(say('a/t', '20').devices).toEqual([])
    expect(say('a/up', 'offline').devices).toMatchObject([{ online: false, values: { t: null } }])
    expect(say('a/up', 'online').devices).toMatchObject([{ online: true, values: { t: '20' } }])
  })

  it('may be described whole, in short, with a common start to their topics', () => {
    const { found, say } = hearing()
    const { listen } = say('homeassistant/device/z/config', {
      '~': 'zig/plug', dev: { ids: ['0x1'], name: '台灯 插座', mdl: 'S60', sa: 'Study' }, o: { name: 'x' }, avty: [{ t: 'zig/bridge', val_tpl: '{{ value_json.state }}' }, { t: '~/up' }], avty_mode: 'all', stat_t: '~',
      cmps: {
        w: { p: 'sensor', dev_cla: 'power', unit_of_meas: 'W', val_tpl: "{{ value_json['power'] | float(0) | round(1) }}" },
        s: { p: 'switch', name: 'Relay', cmd_t: '~/set', val_tpl: '{{ value_json.state }}' },
        n: { p: 'number', name: 'Limit', cmd_t: '~/limit', min: 5, max: 16, cmd_tpl: '{"limit": {{ value }} }', val_tpl: '{{ value_json.limit }}' },
        m: { p: 'select', name: 'After a power cut', ops: ['on', 'off'], cmd_t: '~/mode', val_tpl: '{{ value_json.mode }}' },
        gone: { p: 'sensor' },
      },
    })
    expect(listen.sort()).toEqual(['zig/bridge', 'zig/plug', 'zig/plug/up'])
    say('zig/bridge', { state: 'online' })
    expect(say('zig/plug', { power: '12.34', state: 'ON', limit: 10 }).devices).toEqual([])
    expect(say('zig/plug/up', 'online').devices).toEqual([{ id: '0x1', name: '台灯 插座', slug: '台灯-插座', model: 'S60', area: 'Study', online: true, values: { power: 12.3, relay: true, limit: 10 } }])
    expect(found.command('0x1', 'relay', false)).toMatchObject({ topic: 'zig/plug/set', payload: 'OFF' })
    expect(found.command('0x1', 'limit', 8)).toMatchObject({ payload: '{"limit": 8 }' })
    expect(found.command('0x1', 'after_a_power_cut', 'on')).toMatchObject({ topic: 'zig/plug/mode', payload: 'on' })
    for (const [key, value] of [['limit', 17], ['limit', '8'], ['relay', 'ON'], ['after_a_power_cut', 'boom']] as const) expect(found.command('0x1', key, value)).toEqual({ refused: 'invalid' })
    expect(found.command('0x1', 'power', 1)).toEqual({ refused: 'not_found' })
    expect(found.command('0x2', 'relay', true)).toEqual({ refused: 'not_found' })
    // One of the two it depends on is enough to lose it.
    expect(say('zig/bridge', { state: 'offline' }).devices).toMatchObject([{ online: false }])
  })

  it('are gone once all they described has been taken back', () => {
    const { found, say } = hearing()
    say('homeassistant/sensor/a/t/config', { state_topic: 'a/state', device: { identifiers: ['a'] }, value_template: '{{ value_json.t }}' })
    say('homeassistant/binary_sensor/a/door/config', { state_topic: 'a/door', device_class: 'door', device: { identifiers: ['a'] } })
    expect(say('a/door', 'ON').devices).toMatchObject([{ id: 'a', online: true, values: { door: true } }])
    say('a/state', { t: 20 })
    // The reading goes with what it was a reading of, and is spoken of once.
    expect(say('homeassistant/sensor/a/t/config', '')).toMatchObject({ devices: [{ values: { t: null, door: true } }], leave: ['a/state'] })
    expect(say('a/door', 'OFF').devices[0].values).toEqual({ door: false })
    expect(say('homeassistant/binary_sensor/a/door/config', '')).toMatchObject({ devices: [{ id: 'a', online: false, removed: true }], leave: ['a/door'] })
    expect(found.listening).toEqual([])
    expect(say('a/door', 'OFF').devices).toEqual([])
  })

  it('keep two figures of one name apart, whichever was heard of first', () => {
    const one = (order: string[]) => {
      const { say } = hearing()
      for (const id of order) say(`homeassistant/sensor/a/${id}/config`, { name: 'Temperature', state_topic: `a/${id}`, unit_of_measurement: '°C', device: { identifiers: ['a'] } })
      say('a/in', '20')
      return say('a/out', '5').devices[0].values
    }
    expect(one(['in', 'out'])).toEqual({ temperature: 20, temperature_out: 5 })
    expect(one(['out', 'in'])).toEqual(one(['in', 'out']))
    // Nor does one of them take the name of a third.
    const { say } = hearing()
    for (const [id, name] of [['a', 'Temperature'], ['b', 'Temperature Outside'], ['outside', 'Temperature']]) say(`homeassistant/sensor/x/${id}/config`, { name, state_topic: `x/${id}`, unit_of_measurement: '°C', device: { identifiers: ['x'] } })
    say('x/a', '1')
    say('x/b', '2')
    expect(say('x/outside', '3').devices[0].values).toEqual({ temperature: 1, temperature_outside: 2, temperature_outside_2: 3 })
  })

  it('are there by the last word on it, also where they describe themselves again or later', () => {
    const { found, say } = hearing()
    const config = (id: string) => ({ name: 'Go', command_topic: `${id}/go`, availability: [{ topic: 'bridge' }, { topic: `${id}/up` }], device: { identifiers: id } })
    say('homeassistant/button/a/go/config', config('a'))
    say('bridge', 'online')
    expect(say('a/up', 'offline').devices).toMatchObject([{ online: false }])
    expect(say('homeassistant/button/a/go/config', config('a')).devices).toMatchObject([{ online: false }])
    expect(found.command('a', 'go', null)).toEqual({ refused: 'unavailable' })
    expect(say('bridge', 'online').devices).toMatchObject([{ online: true }])
  })

  it('cannot stop it with what is no figure', () => {
    const odd = { toString: null, valueOf: null }
    const { found, say } = hearing()
    for (const filter of ['', ' | float', ' | int', ' | round(1)', ' | string', ' | lower', ' | trim']) {
      say('homeassistant/sensor/a/t/config', { state_topic: 'a/t', value_template: `{{ value_json.t${filter} }}`, availability: { topic: 'a/up', value_template: `{{ value_json.up${filter} }}` }, device: { identifiers: 'a' } })
      for (const t of [odd, [odd], [], {}]) {
        expect(() => say('a/up', { up: t }), filter).not.toThrow()
        expect(() => say('a/t', { t }), filter).not.toThrow()
      }
    }
    for (const [platform, value] of [['switch', true], ['number', 1], ['select', 'x'], ['text', 'x'], ['button', null]] as const) {
      const all = Object.fromEntries(['name', 'device_class', 'state_on', 'state_off', 'payload_on', 'payload_off', 'payload_press', 'min', 'max', 'command_template', 'unit_of_measurement', 'schema', 'retain'].map((k) => [k, odd]))
      say(`homeassistant/${platform}/b/${platform}/config`, { ...all, options: [odd, 'x'], state_topic: 'b/s', command_topic: 'b/set', device: { identifiers: 'b' } })
      expect(() => say('b/s', 'ON'), platform).not.toThrow()
      expect(found.command('b', platform, value), platform).toMatchObject({ topic: 'b/set' })
    }
  })

  it('cannot make it run a program, listen to everything or write to a pattern', () => {
    const { found, say, said } = hearing()
    expect(say('homeassistant/sensor/a/t/config', { state_topic: 'a/t', value_template: '{% for i in range(9) %}x{% endfor %}' }).listen).toEqual([])
    expect(say('homeassistant/sensor/a/t/config', { state_topic: '#' }).listen).toEqual([])
    expect(say('homeassistant/switch/a/t/config', { command_topic: 'a/+/set', device: { identifiers: 'a' } }).listen).toEqual([])
    expect(found.command('a', 't', true)).toEqual({ refused: 'not_found' })
    expect(say('homeassistant/sensor/a/t/config', '{').devices).toEqual([])
    expect(said).toHaveLength(2)
    expect(said[0]).toContain('{% for')
  })

  it('have their templates read as far as a path and a few filters go', () => {
    const of = (source: string, payload: string) => readTemplate(source)?.(payload)
    expect(of('{{ value }}', 'x')).toBe('x')
    expect(of('{{value|int}}', '4.7')).toBe(4)
    expect(of('{{ value_json.a[1]["b c"] }}', '{"a":[0,{"b c":7}]}')).toBe(7)
    expect(of('{{ value_json.a.b }}', '{"a":3}')).toBeUndefined()
    expect(of('{{ value_json.constructor }}', '{}')).toBeUndefined()
    expect(of("{{ value_json.a | default('none') | upper }}", '{}')).toBe('NONE')
    expect(of('{{ value_json.a }}', 'not json')).toBeUndefined()
    expect(readTemplate(`{{ value_json.${'a'.repeat(600)} }}`)).toBeNull()
    for (const beyond of ['{{ value_json.a / 10 }}', '{{ states("x") }}', '{{ value_json.a | from_json }}', 'x{{ value }}', '{{ value.x }}', '{{ value | round(x) }}']) expect(readTemplate(beyond), beyond).toBeNull()
  })
})

describe('a gateway to them', () => {
  const MODEL = readModel({
    id: 'rooms', title: 'Rooms', places: [{ id: 'HOME', name: 'Home', origin: [0, 0], size: [9, 9] }],
    types: {
      node: {
        label: 'Node', size: [1, 1, 1], stands: 'room', silent: 3,
        properties: { room: { label: 'Room', kind: 'ref' }, online: { label: 'Online', kind: 'flag' }, temperature: { label: 'Temperature' }, target: { label: 'Target' } },
        commands: { identify: { label: 'Identify', when: 'online', set: {} }, warm: { label: 'Warm', inputs: { to: { label: 'To' } }, set: { target: 'input.to' } } },
      },
      room: { label: 'Room', size: [3, 1, 3] },
    },
    entities: [{ id: 'living', type: 'room', place: 'HOME', at: [0, 0] }, { id: 'new', type: 'room', place: 'HOME', at: [3, 0] }],
  }).model!
  const settings = (url: string) => ({
    connectors: [{
      kind: 'homeassistant', name: 'nodes', url,
      mapping: { id: 'id', prefix: 'W-', gone: 'removed', type: { path: 'model', names: { 'Wyvern env-node': 'node' } }, place: 'HOME', properties: { online: 'online', temperature: 'values.temperature', room: { path: 'slug', names: { 'living-room': 'living', '*': 'new' } } } },
    }],
    commands: { via: 'nodes', send: { identify: { to: 'identify' }, warm: { to: 'target', value: 'input.to * 2' } } },
  })
  const E = `W-${ID}`

  it('shows a new device without a setting, tells it what to do, and lets it go', async () => {
    const broker = await testBroker()
    open.push(broker.close)
    expect(settingsProblems({ ...settings(broker.url), model: 'x' })).toEqual([])
    const said: string[] = []
    const gateway = createGateway({ ...settings(broker.url), model: MODEL, log: (line) => said.push(line) })
    open.push(() => gateway.close())
    const node = () => gateway.things({ type: 'node' })[0]
    const command = (name: string, inputs?: Record<string, number>) => gateway.command({ type: 'command', entity: E, command: name, ...(inputs ? { inputs } : {}) })
    for (const [topic, payload] of NODE) broker.say(topic, payload, true)
    await vi.waitFor(() => expect(node()).toMatchObject({ id: E, place: 'HOME', values: { room: 'living', online: true, temperature: 21.5 } }))
    expect(await command('identify')).toEqual({ ok: true })
    expect(broker.told).toEqual([{ topic: `wyvern/${ID}/identify`, payload: 'PRESS', qos: 1, retain: false }])
    // The device has no such component.
    expect(await command('warm', { to: 20 })).toEqual({ ok: false, reason: 'not_found' })
    broker.say('homeassistant/number/x/target/config', JSON.stringify({ name: 'Target', min: 0, max: 60, command_topic: 'x/target', device: { identifiers: [ID] } }), true)
    await vi.waitFor(async () => expect(await command('warm', { to: 20 })).toEqual({ ok: true }))
    expect(broker.told.at(-1)).toMatchObject({ topic: 'x/target', payload: '40' })

    // One in another room, and one of a make the model knows nothing of.
    for (const [topic, payload] of NODE) broker.say(topic.replaceAll(ID, 'attic-0'), payload.replaceAll(ID, 'attic-0').replaceAll('Living room', 'Attic'), true)
    await vi.waitFor(() => expect(gateway.things({ type: 'node' }).map((t) => t.values.room)).toEqual(['living', 'new']))

    broker.say(`wyvern/${ID}/status`, 'offline', true)
    await vi.waitFor(() => expect(node().values).toMatchObject({ online: false, temperature: null }))
    expect(await command('identify')).toEqual({ ok: false, reason: 'invalid_state' })
    for (const [topic] of NODE) if (topic.startsWith('homeassistant/')) broker.say(topic, '', true)
    broker.say('homeassistant/number/x/target/config', '', true)
    await vi.waitFor(() => expect(gateway.things({ type: 'node' })).toHaveLength(1))
    expect(said).toEqual([])
  })

  it('sends no command later than it was given', async () => {
    const broker = await testBroker()
    open.push(broker.close)
    const gateway = createGateway({ ...settings(broker.url), model: MODEL, log: () => {} })
    open.push(() => gateway.close())
    for (const [topic, payload] of NODE) broker.say(topic, payload, true)
    await vi.waitFor(() => expect(gateway.things({ type: 'node' })).toHaveLength(1))
    broker.quiet.on = true
    const sent = gateway.command({ type: 'command', entity: E, command: 'identify' })
    await new Promise((done) => setTimeout(done, 100))
    broker.drop()
    expect(await sent).toEqual({ ok: false, reason: 'unavailable' })
    expect(await gateway.command({ type: 'command', entity: E, command: 'identify' })).toEqual({ ok: false, reason: 'unavailable' })
    broker.quiet.on = false
    // It connects again by itself, and hears of its devices again.
    await vi.waitFor(() => expect(gateway.health()).toMatchObject({ connectors: [{ ok: true }] }), 8000)
    await vi.waitFor(() => expect(broker.asked.topics).toContain(`wyvern/${ID}/state`))
    expect(broker.told).toEqual([])
  }, 15_000)

  it('writes to a topic of its own making over plain MQTT', async () => {
    const broker = await testBroker()
    open.push(broker.close)
    const gateway = createGateway({ model: MODEL, connectors: [{ kind: 'mqtt', name: 'b', url: broker.url, topics: ['x/+'], mapping: { id: '$topic.1', type: 'node' } }], commands: { via: 'b', send: { warm: { to: 'x/{id}/set', value: 'input.to' } } }, log: () => {} })
    open.push(() => gateway.close())
    await vi.waitFor(() => expect(gateway.health()).toMatchObject({ connectors: [{ ok: true }] }))
    broker.say('x/7', '1')
    broker.say('x/a#b', '1')
    await vi.waitFor(() => expect(gateway.things({ type: 'node' })).toHaveLength(2))
    const warm = (entity: string) => gateway.command({ type: 'command', entity, command: 'warm', inputs: { to: 21 } })
    expect(await warm('7')).toEqual({ ok: true })
    expect(broker.told).toEqual([{ topic: 'x/7/set', payload: '21', qos: 1, retain: false }])
    expect(await warm('a#b')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('names what is wrong with where its commands go', () => {
    const { connectors } = settings('mqtt://b.example')
    const of = (commands: unknown, more: object[] = []) => settingsProblems({ connectors: [...connectors, ...more], commands }).join('\n')
    expect(of({ via: 'nodes', send: { identify: { to: 'identify' } } })).toBe('')
    expect(of({ via: 'x', send: { identify: { to: 'identify' } } })).toMatch(/via: expected the name/)
    expect(of({ via: 'nodes', send: { identify: { to: 'identify' } } }, connectors)).toMatch(/2 are called/)
    expect(of({ via: 'api', send: { a: { to: 'b' } } }, [{ name: 'api', url: 'http://a.example', mapping: { id: 'x' } }])).toMatch(/kind http sends nothing/)
    expect(of({ via: 'nodes', url: 'http://x.example', send: { a: {}, b: { to: 'x', value: '1 +' }, c: { to: 'x', qos: 1 } } })).toMatch(/url[^]*send\.a[^]*b\.value[^]*c\.qos/)
    expect(of({ via: 'nodes' })).toMatch(/commands\.send/)
    expect(settingsProblems({ connectors: [{ ...connectors[0], prefix: 'a/#', headers: {} }] })).toHaveLength(2)
    expect(() => createGateway({ model: MODEL, connectors, commands: { via: 'nodes', send: { dance: { to: 'x' } } } })).toThrow(/dance/)
  })
})
