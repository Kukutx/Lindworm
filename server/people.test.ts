import { afterEach, describe, expect, it, vi } from 'vitest'
import { readModel, type TwinModel } from '../src/twin/model'
import { createApi } from './api'
import { createHandler, parseCors, serverOptions } from './http'
import { givenTo, mayGive, peopleProblems, personOf, type PeopleSettings } from './people'
import { createGateway, type GatewayOptions } from './twin'
import { settingsProblems } from './twins'

const thing = (commands: string[]) => ({ label: 'Thing', size: [1, 1, 1], properties: { on: { label: 'On', kind: 'flag', initial: true } }, simulate: { on: 'on' }, commands: Object.fromEntries(commands.map((name) => [name, { label: name, set: { on: '!on' } }])) })
const model = readModel({
  id: 'plant',
  title: 'Plant',
  places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [20, 20] }],
  types: { pump: thing(['restart', 'stop']), oven: thing(['restart']), wall: { label: 'Wall', size: [1, 1, 1] } },
  entities: [{ id: 'P1', type: 'pump', place: 'A', at: [0, 0] }, { id: 'O1', type: 'oven', place: 'A', at: [5, 0] }],
}).model as TwinModel

const people: PeopleSettings = { header: 'X-Forwarded-User', groups: 'X-Forwarded-Groups', may: { restart: ['*'], 'oven.restart': ['group:heat', 'anna'], stop: ['anna'] } }
const anna = { name: 'anna', groups: [] }
const ben = { name: 'ben', groups: ['heat', 'night'] }

describe('who may give a command', () => {
  it('is said by the command, more closely by its type, and otherwise by nobody', () => {
    expect(givenTo(people, anna, model)).toEqual({ pump: ['restart', 'stop'], oven: ['restart'] })
    expect(givenTo(people, ben, model)).toEqual({ pump: ['restart'], oven: ['restart'] })
    expect(givenTo(people, { name: 'cleo', groups: [] }, model)).toEqual({ pump: ['restart'], oven: [] })
    // Not signed in: nothing, not even what everybody may.
    expect(givenTo(people, null, model)).toEqual({ pump: [], oven: [] })
    expect(mayGive({ ...people, may: { '*': ['*'], stop: [] } }, anna, 'pump', 'stop')).toBe(false)
    expect(mayGive({ ...people, may: { '*': ['*'], stop: [] } }, anna, 'pump', 'restart')).toBe(true)
    // What every object has is in no list.
    expect(mayGive(people, anna, 'pump', 'toString')).toBe(false)
  })

  it('takes a person and a group of the same name apart', () => {
    const only: PeopleSettings = { ...people, may: { stop: ['group:heat'] } }
    expect(mayGive(only, { name: 'heat', groups: [] }, 'pump', 'stop')).toBe(false)
    expect(mayGive(only, { name: 'group:heat', groups: [] }, 'pump', 'stop')).toBe(false)
    expect(mayGive({ ...people, may: { stop: ['heat'] } }, ben, 'pump', 'stop')).toBe(false)
  })

  it('reads the names as a proxy sends them', () => {
    const read = (values: Record<string, string>) => personOf(new Headers(values), people)
    expect(read({ 'x-forwarded-user': ' anna ', 'x-forwarded-groups': 'heat, night|day,,' })).toEqual({ name: 'anna', groups: ['heat', 'night|day'] })
    expect(personOf(new Headers({ 'x-forwarded-user': 'anna', 'x-forwarded-groups': 'heat|night, day' }), { ...people, separator: '|' })!.groups).toEqual(['heat', 'night, day'])
    const utf8 = String.fromCharCode(...new TextEncoder().encode('Niccolò'))
    expect(read({ 'x-forwarded-user': utf8 })).toEqual({ name: 'Niccolò', groups: [] })
    expect(read({ 'x-forwarded-user': 'Niccol\xf2' })!.name).toBe('Niccolò')
    expect(read({ 'x-forwarded-user': '  ' })).toBeNull()
    expect(read({ 'x-forwarded-groups': 'heat' })).toBeNull()
    // Another kind of space makes another name of it, and another group.
    for (const space of ['\u00a0', '\u3000', '\ufeff']) {
      const bytes = (name: string) => String.fromCharCode(...new TextEncoder().encode(name))
      const like = read({ 'x-forwarded-user': bytes(`${space}anna${space}`), 'x-forwarded-groups': bytes(`heat${space}`) })
      expect(mayGive(people, like, 'pump', 'stop')).toBe(false)
      expect(mayGive(people, like, 'oven', 'restart')).toBe(false)
    }
    // Sent by a visitor and added to by the proxy: neither of the two.
    const twice = new Headers({ 'x-forwarded-user': 'anna' })
    twice.append('x-forwarded-user', 'cleo')
    expect(mayGive(people, personOf(twice, people), 'pump', 'stop')).toBe(false)
  })

  it('names every slip in the settings, and serves nothing with one', () => {
    expect(peopleProblems(people, model)).toEqual([])
    expect(peopleProblems({ header: 'X Y', group: 'G', may: { stopp: ['anna'], stop: 'anna', restart: ['group:heat'], 'wall.stop': [''] } }, model)).toEqual([
      'people.group: there is no such setting',
      'people.header: expected the name of the header the proxy names the person in',
      'people.may.stopp: the model has no such command',
      'people.may.stop: expected a list of people, of "group:name" and of "*"',
      'people.may.restart: names a group, and "people.groups" does not say which header has them',
      'people.may.wall.stop: the model has no such command',
      'people.may.wall.stop: expected a list of people, of "group:name" and of "*"',
    ])
    // A header that says something else, or holds a secret, and entries that nobody could ever be.
    for (const header of ['X-Lindworm-Proxy', 'authorization', 'Host']) expect(peopleProblems({ header, may: {} })).toHaveLength(1)
    expect(peopleProblems({ header: 'X-User', groups: 'x-user', may: {} })).toHaveLength(1)
    expect(peopleProblems({ header: 'X-User', separator: '', may: {} })).toEqual(['people.separator: expected one character'])
    for (const who of ['group: heat', ' anna', '*@example.com', 'group:', 'group:*']) expect(peopleProblems({ header: 'X-User', groups: 'X-Groups', may: { stop: [who] } }), who).toHaveLength(1)
    // There and empty is a slip, not "nobody is asked".
    for (const empty of [null, false, '', 0]) expect(() => createGateway({ model, people: empty as unknown as PeopleSettings }), String(empty)).toThrow(/people/)
    expect(peopleProblems({ header: 'X-User' })).toEqual(['people.may: expected the commands by name, each with a list of who may give it'])
    expect(settingsProblems({ people: [] })).toEqual(['people: expected "header" and "may"'])
    expect(() => createGateway({ model, people: { header: 'X-User', may: { stopp: [] } } })).toThrow(/stopp/)
  })
})

describe('a gateway that knows who asks', () => {
  const closers: (() => unknown)[] = []
  afterEach(async () => {
    vi.restoreAllMocks()
    for (const close of closers.splice(0)) await close()
  })

  function served(options: Partial<GatewayOptions> = {}, proxyToken?: string, ingestToken?: string) {
    const said: string[] = []
    const gateway = createGateway({ model, people, log: (line) => said.push(line), ...options })
    const api = createApi(() => gateway, { proxyToken, ingestToken })
    closers.push(() => (api.close(), gateway.close()))
    const handler = createHandler({ api: null, twins: new Map([['plant', api]]), cors: parseCors('*') })
    const ask = async (path: string, headers: Record<string, string> = {}, { address = '127.0.0.1', body }: { address?: string; body?: unknown } = {}) => {
      const res = await handler(new Request(`http://localhost/api/v2/plant${path}`, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), { address })
      return { status: res.status, body: await res.json() }
    }
    return { said, ask, stop: (headers: Record<string, string>, from?: { address?: string }) => ask('/commands', headers, { ...from, body: { type: 'command', entity: 'P1', command: 'stop' } }) }
  }

  it('takes a command from those who may give it, tells each what they may, and says who did what', async () => {
    const { ask, stop, said } = served({ simulate: true })
    expect(await stop({ 'X-Forwarded-User': 'anna' })).toEqual({ status: 200, body: { ok: true } })
    expect(await stop({ 'X-Forwarded-User': 'cleo\x9b' })).toEqual({ status: 403, body: { ok: false, reason: 'forbidden' } })
    expect((await stop({})).status).toBe(403)
    expect(said).toEqual(['[lindworm] plant: "stop" for "P1" by "anna": accepted', '[lindworm] plant: "stop" for "P1" by "cleo\\u009b": forbidden', '[lindworm] plant: "stop" for "P1" by nobody known: forbidden'])
    // What is not a command, or of nothing there is, is answered as ever.
    expect((await ask('/commands', { 'X-Forwarded-User': 'anna' }, { body: null })).status).toBe(400)
    expect((await ask('/commands', { 'X-Forwarded-User': 'anna' }, { body: { type: 'command', entity: 'P1', command: { toString: 1, valueOf: 1 } } })).status).toBe(400)
    expect((await ask('/commands', { 'X-Forwarded-User': 'anna' }, { body: { type: 'command', entity: 'P9', command: 'stop' } })).status).toBe(404)

    expect((await ask('/snapshot', { 'X-Forwarded-User': 'cleo' })).body.may).toEqual({ pump: ['restart'], oven: [] })
    expect((await ask('/snapshot')).body.may).toEqual({ pump: [], oven: [] })
    // An assistant is described only what it can do.
    const { types } = (await ask('/overview', { 'X-Forwarded-User': 'cleo' })).body
    expect([types.pump.commands, types.oven.commands]).toEqual([{ restart: 'restart' }, undefined])
  })

  it('believes only its proxy: one on this machine, or one that shows the token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const user = { 'X-Forwarded-User': 'anna' }
    const near = served({ simulate: true })
    expect((await near.stop(user, { address: '10.0.0.8' })).status).toBe(403)
    expect((await near.stop(user, { address: '10.0.0.8' })).status).toBe(403)
    expect(warn).toHaveBeenCalledTimes(1)
    expect((await near.stop(user)).status).toBe(200)

    const far = served({ simulate: true }, 's3cret')
    // With a token, being on the same machine is not enough: everybody who comes through a proxy there is.
    expect((await far.stop(user)).status).toBe(403)
    expect((await far.stop({ ...user, 'X-Lindworm-Proxy': 'nope' }, { address: '10.0.0.8' })).status).toBe(403)
    expect((await far.stop({ ...user, 'X-Lindworm-Proxy': 's3cret' }, { address: '10.0.0.8' })).status).toBe(200)
    expect(warn.mock.calls.flat().join()).not.toContain('s3cret')
  })

  it('takes no word on what a thing is from who may only give commands', async () => {
    const cleo = { 'X-Forwarded-User': 'cleo' }
    const disguise = [{ type: 'gone', id: 'O1' }, { id: 'O1', type: 'pump', properties: { on: true } }]
    const restart = { body: { type: 'command', entity: 'O1', command: 'restart' } }
    // Behind a proxy on this machine everybody calls from it: reports need the token.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response())
    const real = { simulate: false, commands: { url: 'https://mes.example/commands' } }
    const open = served(real)
    expect((await open.ask('/telemetry', cleo, { body: disguise })).status).toBe(401)
    // And with it, what the model lists stays what the model says.
    const { ask } = served(real, undefined, 't0ken')
    expect((await ask('/telemetry', cleo, { body: disguise })).status).toBe(401)
    expect((await ask('/telemetry', { ...cleo, Authorization: 'Bearer t0ken' }, { body: disguise })).body).toMatchObject({ taken: 2 })
    expect((await ask('/snapshot')).body.entities.find((e: { id: string }) => e.id === 'O1').type).toBe('oven')
    expect((await ask('/commands', cleo, restart)).status).toBe(403)
    expect((await ask('/commands', { 'X-Forwarded-User': 'anna' }, restart)).status).toBe(200)
  })

  it('reads the token from the environment, and does not take an empty one for none', () => {
    expect(serverOptions(['node', 'x'], { LINDWORM_PROXY_TOKEN: 't' }).proxyToken).toBe('t')
    expect(serverOptions(['node', 'x'], {}).proxyToken).toBeUndefined()
    for (const empty of ['', ' ']) expect(() => served({}, serverOptions(['node', 'x'], { LINDWORM_PROXY_TOKEN: empty }).proxyToken), empty).toThrow(/empty/)
  })

  it('tells the system that carries a command out who gave it', async () => {
    const sent = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response())
    const { stop } = served({ simulate: false, commands: { url: 'https://mes.example/commands' } })
    expect((await stop({ 'X-Forwarded-User': 'anna' })).status).toBe(200)
    expect((await stop({ 'X-Forwarded-User': 'cleo' })).status).toBe(403)
    expect(sent.mock.calls.map(([, init]) => JSON.parse(String(init!.body)))).toEqual([{ model: 'plant', entity: 'P1', command: 'stop', type: 'pump', by: 'anna' }])
  })

  it('asks nobody who they are without the setting', async () => {
    const { ask, stop, said } = served({ simulate: true, people: undefined })
    expect((await stop({}, { address: '10.0.0.8' })).status).toBe(200)
    expect('may' in (await ask('/snapshot')).body).toBe(false)
    expect(said).toEqual([])
  })
})
