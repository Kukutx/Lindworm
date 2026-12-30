import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '../src/domains/warehouse/protocol/contract.ts'
import { readModel } from '../src/twin/model'
import { createApi } from './api.ts'
import { serveMcp, signed } from './mcpCore.ts'
import type { PeopleSettings } from './people.ts'
import { twinKit } from './mcpTwin.ts'
import { httpBackend, warehouseKit, type Backend } from './mcpWarehouse.ts'
import { createGateway } from './twin.ts'

const createMcpServer = (backend: Backend, { readOnly, version }: { readOnly?: boolean; version?: string } = {}) => serveMcp(warehouseKit(backend, { readOnly }), version)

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
    expect(hello.result).toMatchObject({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'lindworm', version: '9.9.9' } })
    // A revision it has never heard of, or one that has no handshake, gets the newest that has.
    for (const protocolVersion of ['2099-01-01', '2026-07-28']) expect((await ask('initialize', { protocolVersion })).result.protocolVersion).toBe('2025-11-25')
    expect((await ask('ping')).result).toEqual({})
  })

  it('answers requests and stays silent on notifications', async () => {
    expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 3 } })).toBeNull()
    expect((await ask('resources/list')).error).toMatchObject({ code: -32601 })
    expect(((await server.handle({ id: 4, method: 'ping' })) as Reply).error).toMatchObject({ code: -32600 })
  })

  it('serves a client that has no handshake: every request says what it is in, every answer what it is', async () => {
    const meta = (version: string, more = {}) => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': {}, ...more } })
    const about = { 'io.modelcontextprotocol/serverInfo': { name: 'lindworm', version: '9.9.9' } }
    const found = (await ask('server/discover', meta('2026-07-28'))).result
    expect(found).toMatchObject({ resultType: 'complete', supportedVersions: expect.arrayContaining(['2026-07-28', '2025-06-18']), capabilities: { tools: {} }, instructions: expect.stringContaining('logistics yard'), cacheScope: 'private', _meta: about })
    const listed = (await ask('tools/list', meta('2026-07-28'))).result
    expect(listed).toMatchObject({ resultType: 'complete', ttlMs: expect.any(Number), cacheScope: 'private', _meta: about })
    expect(listed.tools).toHaveLength(7)
    const called = (await ask('tools/call', { name: 'find_free_docks', ...meta('2026-07-28') })).result
    expect(called).toMatchObject({ resultType: 'complete', content: [{ type: 'text' }], _meta: about })
    expect(called).not.toHaveProperty('ttlMs')

    expect((await ask('tools/list', meta('2027-01-01'))).error).toMatchObject({ code: -32022, data: { requested: '2027-01-01', supported: expect.arrayContaining(['2026-07-28']) } })
    expect((await ask('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } })).error).toMatchObject({ code: -32602 })
    expect((await ask('server/discover')).error).toMatchObject({ code: -32602 })
    // Gone from this revision, still there for those before it, whose answers are as they were.
    expect((await ask('ping', meta('2026-07-28'))).error).toMatchObject({ code: -32601 })
    expect(Object.keys((await ask('tools/list')).result)).toEqual(['tools'])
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

describe('MCP server of a modelled twin', () => {
  /** The gateway of a small plant behind the routes it is asked by. */
  function plant(options: { simulate?: boolean; readOnly?: boolean; page?: string; people?: PeopleSettings; token?: string; through?: (url: string, init?: RequestInit) => readonly [string, RequestInit?] } = {}) {
    const { model, problems } = readModel({
      id: 'plant',
      title: 'Plant',
      about: 'a small plant',
      places: [{ id: 'A', name: 'Hall', origin: [0, 0], size: [20, 20] }],
      types: {
        tank: {
          label: 'Tank',
          size: [2, 2, 2],
          properties: { level: { label: 'Level', unit: '%', initial: 95 }, open: { label: 'Open', kind: 'flag', initial: true } },
          status: { value: "level > 90 ? 'full' : 'fine'", states: { full: { label: 'Full', tone: 'red' }, fine: { label: 'Fine', tone: 'green' } } },
          simulate: { level: 'level' },
          commands: { shut: { label: 'Shut', when: 'open', set: { open: 'false' } } },
        },
      },
      entities: [{ id: 'T1', type: 'tank', place: 'A', at: [0, 0] }, { id: 'T2', type: 'tank', place: 'A', at: [5, 0], properties: { level: 10 } }],
      kpis: [{ key: 'level', label: 'Level', value: "avg('tank.level')", unit: '%' }],
      rules: [{ id: 'full', type: 'tank', when: 'level > 90', severity: 'warning', text: '{id} is full: {level | 0}%' }],
    })
    expect(problems).toEqual([])
    const gateway = createGateway({ model: model!, simulate: options.simulate ?? true, people: options.people, log: () => {} })
    const api = createApi(() => gateway)
    const fetcher = signed(options.token, (async (url: string, init?: RequestInit) => {
      const { pathname } = new URL(url)
      return (await api.fetch(new Request(...(options.through?.(url, init) ?? [url, init])), pathname.replace('/api/v2/plant', ''), { address: '127.0.0.1' }))!
    }) as typeof fetch)
    const server = serveMcp(() => twinKit('http://plant.test/api/v2/plant/', { readOnly: options.readOnly, fetcher, page: options.page }))
    const call = async (name: string, args?: unknown) => {
      const { result } = (await server.handle(rpc(1, 'tools/call', { name, arguments: args }))) as Reply
      return { text: result.content[0].text as string, isError: !!result.isError }
    }
    gateway.step(0.1)
    return { gateway, server, call, close: () => api.close() }
  }

  it('is offered only the commands of the caller a proxy takes it for', async () => {
    // The proxy: it knows the token, and says whose it is.
    const people = { header: 'X-User', may: { shut: ['assistant'] } }
    const through = (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      if (headers.get('authorization') === 'Bearer t0ken') headers.set('X-User', 'assistant')
      return [url, { ...init, headers }] as const
    }
    const offered = async (token?: string) => {
      const { server, call, close } = plant({ people, through, token })
      const { tools } = ((await server.handle(rpc(1, 'tools/list'))) as Reply).result
      const answer = tools.some((t: { name: string }) => t.name === 'operate') ? await call('operate', { id: 'T1', command: 'shut' }) : null
      close()
      return answer
    }
    expect(await offered('t0ken')).toEqual({ text: 'Accepted. The change will show in list_things shortly.', isError: false })
    expect(await offered()).toBeNull()
  })

  it('describes its tools from what the gateway says there is', async () => {
    const { server, close } = plant()
    const hello = ((await server.handle(rpc(1, 'initialize', {}))) as Reply).result
    expect(hello.serverInfo.title).toBe('Lindworm: Plant')
    expect(hello.instructions).toContain('a small plant')
    const { tools } = ((await server.handle(rpc(2, 'tools/list'))) as Reply).result
    expect(tools.map((t: { name: string }) => t.name)).toEqual(['get_overview', 'list_things', 'operate'])
    expect(tools[1].description).toContain('level = Level (%)')
    expect(tools[2].inputSchema.properties.command.enum).toEqual(['shut'])
    close()
    const looking = plant({ readOnly: true })
    expect(((await looking.server.handle(rpc(1, 'tools/list'))) as Reply).result.tools).toHaveLength(2)
    expect((await looking.call('operate', { id: 'T1', command: 'shut' })).isError).toBe(true)
    looking.close()
  })

  it('answers with figures worked out, narrows a list down, and passes a command on', async () => {
    const { call, close } = plant()
    expect(JSON.parse((await call('get_overview')).text)).toMatchObject({
      simulated: true,
      kpis: [{ key: 'level', value: 52.5, unit: '%' }],
      types: { tank: { count: 2, reported: 2, states: { full: 1, fine: 1 } } },
      alerts: [{ rule: 'full', thing: 'T1', text: 'T1 is full: 95%' }],
    })
    expect(JSON.parse((await call('list_things', { status: 'full' })).text)).toMatchObject([{ id: 'T1', status: 'full', values: { level: 95, open: true } }])
    expect(await call('operate', { id: 'T1', command: 'shut' })).toMatchObject({ isError: false })
    expect(JSON.parse((await call('list_things', { id: 'T1' })).text)[0].values.open).toBe(false)
    expect(await call('operate', { id: 'T1', command: 'shut' })).toEqual({ isError: true, text: 'Rejected: invalid_state.' })
    expect((await call('list_things', { colour: 'red' })).isError).toBe(true)
    close()
  })

  it('shows its map to a client that can show a page, and to no other', async () => {
    const { server, close } = plant({ page: '<!doctype html>the page' })
    const ask = async (method: string, params: object, extensions: object) =>
      (await server.handle(rpc(1, method, { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': { extensions } } }))) as Reply
    const shows = { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } }
    const names = async (extensions: object) => (await ask('tools/list', {}, extensions)).result.tools.map((t: { name: string }) => t.name)
    expect(await names({})).toEqual(['get_overview', 'list_things', 'operate'])
    expect(await names({ 'io.modelcontextprotocol/ui': { mimeTypes: ['text/other'] } })).not.toContain('show_map')
    expect((await ask('tools/call', { name: 'show_map' }, {})).result.isError).toBe(true)

    const tool = (await ask('tools/list', {}, shows)).result.tools.find((t: { name: string }) => t.name === 'show_map')
    expect(tool).toMatchObject({ annotations: { readOnlyHint: true }, _meta: { ui: { resourceUri: 'ui://lindworm/map' } } })
    const uri = tool._meta.ui.resourceUri
    expect((await ask('resources/read', { uri }, shows)).result).toMatchObject({ ttlMs: expect.any(Number), contents: [{ uri, mimeType: 'text/html;profile=mcp-app', text: '<!doctype html>the page' }] })
    expect((await ask('resources/list', {}, shows)).result.resources).toMatchObject([{ uri }])
    expect((await ask('resources/read', { uri: 'ui://lindworm/other' }, shows)).error).toMatchObject({ code: -32602 })

    const { content, structuredContent } = (await ask('tools/call', { name: 'show_map', arguments: { thing: 'T1' } }, shows)).result
    // A few words for the model, the shapes for the page.
    expect(content[0].text).toMatch(/^The map is shown, as of \d\d:\d\d of a simulated demo: 2 things in Hall\. Pointed out: T1 \(Tank\), Full\. Open alerts: T1 is full: 95%\.$/)
    expect(structuredContent).toMatchObject({ title: 'Plant', things: [{ id: 'T1', tone: 'red' }, { id: 'T2', tone: 'green' }], about: { id: 'T1', readings: [{ label: 'Level', text: '95%' }, { label: 'Open', text: 'yes' }] } })
    expect((await ask('tools/call', { name: 'show_map', arguments: { thing: 'T9' } }, shows)).result).toMatchObject({ content: [{ text: expect.stringContaining('There is no thing "T9"') }], structuredContent: { things: [{ id: 'T1' }, { id: 'T2' }] } })

    // With a handshake it is said once.
    const before = async () => ((await server.handle(rpc(1, 'tools/list'))) as Reply).result.tools.length
    expect(await before()).toBe(3)
    await server.handle(rpc(1, 'initialize', { protocolVersion: '2025-11-25', capabilities: { extensions: shows } }))
    expect(await before()).toBe(4)
    close()
  })

  it('says of what nobody has reported that it is not known', async () => {
    const { call, close } = plant({ simulate: false })
    expect(JSON.parse((await call('get_overview')).text)).toMatchObject({ simulated: false, kpis: [{ value: null }], types: { tank: { reported: 0, states: {} } }, alerts: [] })
    expect(JSON.parse((await call('list_things')).text)[0]).toMatchObject({ id: 'T1', status: null, reported: null, values: { level: null } })
    close()
  })

  it('says that the gateway is away, and works once it is back', async () => {
    let up = false
    const kit = async () => {
      if (!up) throw new Error('connect ECONNREFUSED')
      return warehouseKit((await yard()).backend)
    }
    const server = serveMcp(kit)
    expect(((await server.handle(rpc(1, 'initialize', {}))) as Reply).result.serverInfo.name).toBe('lindworm')
    expect(((await server.handle(rpc(2, 'tools/list'))) as Reply).error!.message).toContain('ECONNREFUSED')
    up = true
    expect(((await server.handle(rpc(3, 'tools/list'))) as Reply).result.tools).toHaveLength(7)
  })
})
