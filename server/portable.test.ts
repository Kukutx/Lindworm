import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApi, createGateway, createHandler, parseCors, readModel } from './portable'

/** Every module `from` leads to, and every package any of them names. Types are left out: nothing runs of them. */
function reached(from: string, seen = new Set<string>(), packages = new Set<string>()) {
  if (seen.has(from)) return { seen, packages }
  seen.add(from)
  const text = readFileSync(from, 'utf8').replace(/^(import|export) type .*$/gm, '')
  for (const [, to] of text.matchAll(/(?:from|import)\s*\(?\s*'([\w@./:-]+)'/g)) {
    if (!to.startsWith('.')) packages.add(to)
    else reached(resolve(dirname(from), to.endsWith('.ts') ? to : `${to}.ts`), seen, packages)
  }
  return { seen, packages }
}

describe('the portable core', () => {
  it('leads to nothing of any runtime, and to one package that only a source of its kind loads', () => {
    const { seen, packages } = reached(resolve('server/portable.ts'))
    expect(seen.size).toBeGreaterThan(12)
    expect([...packages]).toEqual(['mqtt'])
    for (const file of seen) expect(readFileSync(file, 'utf8'), file).not.toMatch(/\bprocess\.|\bBuffer\b|\brequire\(/)
  })

  it('answers a request as it comes, with no server about it', async () => {
    const { model } = readModel({
      id: 'plant',
      title: 'Plant',
      places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [9, 9] }],
      types: { oven: { label: 'Oven', size: [1, 1, 1], properties: { heat: { label: 'Heat', initial: 20 }, target: { label: 'Target', initial: 200 } }, simulate: { heat: 'approach(heat, target, 100 * dt)' }, commands: { set: { label: 'Set', inputs: { to: { label: 'To', max: 300 } }, set: { target: 'input.to' } } } } },
      entities: [{ id: 'O1', type: 'oven', place: 'A', at: [0, 0] }],
    })
    const gateway = createGateway({ model: model!, now: () => 1_700_000_000_000 })
    const api = createApi(() => gateway)
    const handler = createHandler({ api: null, twins: new Map([['plant', api]]), cors: parseCors('*') })
    const ask = async (path: string, body?: unknown) => {
      const res = await handler(new Request(`http://localhost/api/v2/plant${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), { address: undefined })
      return [res.status, await res.json()]
    }
    expect(await ask('/snapshot')).toMatchObject([200, { version: 'v2', entities: [{ id: 'O1', properties: { heat: 20 } }] }])
    expect(await ask('/commands', { type: 'command', entity: 'O1', command: 'set', inputs: { to: 180 } })).toEqual([200, { ok: true }])
    expect(await ask('/commands', { type: 'command', entity: 'O1', command: 'set', inputs: { to: 999 } })).toEqual([400, { ok: false, reason: 'invalid' }])
    // Who does not say from where it asks reports nothing.
    expect((await ask('/telemetry', { id: 'O1' }))[0]).toBe(401)
    api.close()
    gateway.close()
  })
})
