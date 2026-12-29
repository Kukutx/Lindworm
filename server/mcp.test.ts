import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '../src/domains/warehouse/protocol/contract.ts'
import { createMcpServer, httpBackend, type Backend } from './mcpCore.ts'

/** The reference backend in-process, standing in for the HTTP one. */
async function yard() {
  vi.resetModules()
  const { createMockBackend } = await import('../src/domains/warehouse/backend/mockBackend.ts')
  const mock = createMockBackend()
  const sent: Command[] = []
  const backend: Backend = {
    snapshot: async () => structuredClone(mock.snapshot()),
    command: async (c) => {
      sent.push(c)
      return mock.command(c)
    },
  }
  return { mock, backend, sent }
}

const rpc = (id: number, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, params })
type Reply = { id: number; result?: any; error?: { code: number; message: string } }

describe('MCP server', () => {
  let ctx: Awaited<ReturnType<typeof yard>>
  let server: ReturnType<typeof createMcpServer>
  const ask = async (method: string, params?: unknown) => (await server.handle(rpc(1, method, params))) as Reply
  const call = async (name: string, args?: unknown) => (await ask('tools/call', { name, arguments: args })).result as { content: { type: string; text: string }[]; isError?: boolean }

  beforeEach(async () => {
    ctx = await yard()
    server = createMcpServer(ctx.backend, { version: '9.9.9' })
  })

  it('introduces itself and agrees a protocol version', async () => {
    const hello = await ask('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    expect(hello.result).toMatchObject({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'waretrack', version: '9.9.9' } })
    // A revision it has never heard of gets its own newest instead.
    expect((await ask('initialize', { protocolVersion: '2099-01-01' })).result.protocolVersion).toBe('2025-06-18')
    expect((await ask('ping')).result).toEqual({})
  })

  it('answers requests and stays silent on notifications', async () => {
    expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 3 } })).toBeNull()
    expect((await ask('resources/list')).error).toMatchObject({ code: -32601 })
    expect(((await server.handle({ id: 4, method: 'ping' })) as Reply).error).toMatchObject({ code: -32600 })
  })

  it('lists its tools with schemas and honest hints', async () => {
    const { tools } = (await ask('tools/list')).result
    expect(tools.map((t: { name: string }) => t.name)).toEqual(['get_yard_overview', 'list_trucks', 'find_free_docks', 'set_dock_closed', 'set_truck_held', 'depart_truck_now', 'set_forklift_resting'])
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(40)
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false })
      expect(typeof tool.title).toBe('string')
    }
    const hint = (name: string) => tools.find((t: { name: string }) => t.name === name).annotations.readOnlyHint
    expect(hint('get_yard_overview')).toBe(true)
    expect(hint('set_dock_closed')).toBe(false)
    // Only sending a truck off early cannot be taken back.
    const destructive = tools.filter((t: { annotations: { destructiveHint: boolean } }) => t.annotations.destructiveHint).map((t: { name: string }) => t.name)
    expect(destructive).toEqual(['depart_truck_now'])
  })

  it('offers no commands when read-only', async () => {
    server = createMcpServer(ctx.backend, { readOnly: true })
    const { tools } = (await ask('tools/list')).result
    expect(tools.map((t: { name: string }) => t.name)).toEqual(['get_yard_overview', 'list_trucks', 'find_free_docks'])
    const refused = await call('set_dock_closed', { dock_id: 'WH-01:Bay 1', closed: true })
    expect(refused.isError).toBe(true)
    expect(ctx.sent).toHaveLength(0)
  })

  it('reads the yard as compact JSON', async () => {
    const overview = JSON.parse((await call('get_yard_overview')).content[0].text)
    expect(overview.clock).toMatch(/^\d\d:\d\d$/)
    expect(overview.sites).toHaveLength(5)
    // A bay in use has a truck docked or reversing in, as the interface counts it: none booked for a truck still inbound.
    for (const site of overview.sites) {
      const docked = overview.trucks.filter((t: { site: string; status: string }) => t.site === site.id && (t.status === 'docked' || t.status === 'docking'))
      expect(site.docksInUse).toBe(new Set(docked.map((t: { dock: string }) => t.dock)).size)
    }
    expect(overview.sites.some((s: { docksInUse: number }) => s.docksInUse > 0)).toBe(true)
    expect(overview.trucks.length).toBeGreaterThan(0)
    expect(overview.trucks[0]).toHaveProperty('pallets')

    const one = JSON.parse((await call('get_yard_overview', { site: 'WH-02' })).content[0].text)
    expect(one.sites.map((s: { id: string }) => s.id)).toEqual(['WH-02'])
    expect(one.trucks.every((t: { site: string }) => t.site === 'WH-02')).toBe(true)
    expect(one.docks.every((d: { id: string }) => d.id.startsWith('WH-02:'))).toBe(true)
    // Its forklifts, idle ones included, and no other site's.
    const all = (await ctx.backend.snapshot()).forklifts
    const own = all.filter((f) => f.siteId === 'WH-02').map((f) => f.id)
    expect(own.length).toBeGreaterThan(0)
    expect(one.forklifts.map((f: { id: string }) => f.id).sort()).toEqual(own.sort())
    expect(all.some((f) => f.siteId !== 'WH-02' && !f.truckId)).toBe(true)

    // A backend that does not say where its forklifts are: only those serving the site's trucks can be placed.
    const unplaced: Backend = { ...ctx.backend, snapshot: async () => { const s = await ctx.backend.snapshot(); for (const f of s.forklifts) delete f.siteId; return s } }
    server = createMcpServer(unplaced)
    const guessed = JSON.parse((await call('get_yard_overview', { site: 'WH-02' })).content[0].text)
    expect(guessed.forklifts.every((f: { truck: string | null }) => f.truck && one.trucks.some((t: { id: string }) => t.id === f.truck))).toBe(true)

    // Inbound means on the road or at the gate: a truck reversing into its bay counts as docked, once.
    const reversing: Backend = { ...ctx.backend, snapshot: async () => { const s = await ctx.backend.snapshot(); for (const t of s.trucks) if (t.siteId === 'WH-02') t.status = 'docking'; return s } }
    server = createMcpServer(reversing)
    const parked = JSON.parse((await call('get_yard_overview', { site: 'WH-02' })).content[0].text)
    expect(parked.trucks.length).toBeGreaterThan(0)
    expect(parked.sites[0]).toMatchObject({ trucksDocked: parked.trucks.length, trucksInbound: 0 })
    // Bays in use: each bay with a truck docked or reversing in, once.
    expect(parked.sites[0].docksInUse).toBe(new Set(parked.trucks.map((t: { dock: string }) => t.dock)).size)
    // Listed as docked as well, as many as the overview counts, though each still says it is reversing.
    const listed = JSON.parse((await call('list_trucks', { site: 'WH-02', status: 'docked' })).content[0].text)
    expect(listed).toHaveLength(parked.sites[0].trucksDocked)
    expect(listed.every((t: { status: string }) => t.status === 'docking')).toBe(true)
    server = createMcpServer(ctx.backend)

    const docked = JSON.parse((await call('list_trucks', { status: 'docked' })).content[0].text)
    expect(docked.length).toBeGreaterThan(0)
    expect(docked.every((t: { status: string }) => t.status === 'docked' || t.status === 'docking')).toBe(true)
  })

  it('finds bays that are open and unbooked, and stops listing one once it is closed', async () => {
    const free = JSON.parse((await call('find_free_docks')).content[0].text) as string[]
    expect(free.length).toBeGreaterThan(0)
    const snapshot = ctx.mock.snapshot()
    for (const id of free) expect(snapshot.trucks.some((t) => t.dockId === id)).toBe(false)

    const done = await call('set_dock_closed', { dock_id: free[0], closed: true })
    expect(done.isError).toBeUndefined()
    expect(ctx.sent).toEqual([{ type: 'dock.setClosed', dockId: free[0], closed: true }])
    expect(JSON.parse((await call('find_free_docks')).content[0].text)).not.toContain(free[0])
  })

  it('reports a rejected command and a bad argument as tool errors the model can read', async () => {
    const rejected = await call('depart_truck_now', { truck_id: 'TRK-0000' })
    expect(rejected).toMatchObject({ isError: true, content: [{ type: 'text', text: 'Rejected: not_found.' }] })

    expect((await call('set_dock_closed', { dock_id: 'WH-01:Bay 1' })).content[0].text).toContain('"closed" is required')
    expect((await call('set_dock_closed', { dock_id: 'WH-01:Bay 1', closed: 'yes' })).content[0].text).toContain('must be a boolean')
    expect((await call('get_yard_overview', { site: 'WH-77' })).content[0].text).toContain('must be one of')
    expect((await call('get_yard_overview', { extra: 1 })).content[0].text).toContain('unknown field')
    expect((await call('launch_rocket')).isError).toBe(true)
    // Only the well-formed one reached the backend.
    expect(ctx.sent).toEqual([{ type: 'truck.departNow', truckId: 'TRK-0000' }])
  })

  it('says so when the backend cannot be reached', async () => {
    server = createMcpServer({ snapshot: () => Promise.reject(new Error('connect ECONNREFUSED')), command: () => Promise.reject(new Error('connect ECONNREFUSED')) })
    const answer = await call('get_yard_overview')
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).toContain('could not be reached')
  })
})

describe('backend over HTTP', () => {
  it('speaks the contract: snapshot, then commands with their status codes', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      if (url.endsWith('/snapshot')) return new Response(JSON.stringify({ version: 'v1', seq: 3 }), { status: 200 })
      return new Response(JSON.stringify({ ok: false, reason: 'invalid_state' }), { status: 409 })
    }) as typeof fetch
    const backend = httpBackend('http://yard.test/api/v1/', fetcher)

    expect(await backend.snapshot()).toMatchObject({ seq: 3 })
    expect(await backend.command({ type: 'truck.departNow', truckId: 'TRK-1' })).toEqual({ ok: false, reason: 'invalid_state' })
    expect(calls[0][0]).toBe('http://yard.test/api/v1/snapshot')
    expect(calls[1][0]).toBe('http://yard.test/api/v1/commands')
    expect(calls[1][1]).toMatchObject({ method: 'POST', body: '{"type":"truck.departNow","truckId":"TRK-1"}' })

    for (const status of [413, 415]) {
      const limited = httpBackend('http://yard.test/api/v1', (async () => new Response(JSON.stringify({ ok: false, reason: 'invalid' }), { status })) as typeof fetch)
      expect(await limited.command({ type: 'truck.departNow', truckId: 'TRK-1' })).toEqual({ ok: false, reason: 'invalid' })
    }

    const refused = httpBackend('http://yard-server:8787/api/v1', (async () => new Response(JSON.stringify({ ok: false, reason: 'forbidden' }), { status: 403 })) as typeof fetch)
    await expect(refused.snapshot()).rejects.toThrow('add "yard-server:8787" to its ALLOWED_HOSTS')

    const broken = httpBackend('http://yard.test/api/v1', (async () => new Response('oops', { status: 502 })) as typeof fetch)
    await expect(broken.snapshot()).rejects.toThrow('502')
    await expect(broken.command({ type: 'truck.departNow', truckId: 'TRK-1' })).rejects.toThrow('502')
  })
})
