import { beforeAll, describe, expect, it, vi } from 'vitest'
import { OPERATION_TOOLS, toAnthropicTools, toCommand, toOpenAITools } from '../domains/warehouse/protocol/tools'

beforeAll(() => {
  vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
})

async function fresh() {
  vi.resetModules()
  await import('../testing/warehouse')
  const { primeWorld } = await import('../domains/warehouse/sim/simulation')
  const { world } = await import('../domains/warehouse/sim/world')
  const { useStore } = await import('../store/useStore')
  const { createHostApi } = await import('./bridge')
  const tools = await import('./tools')
  const { config } = await import('../app/config')
  primeWorld()
  return { world, useStore, api: createHostApi().api, config, ...tools }
}

describe('tools for an assistant', () => {
  it('are well-formed definitions with unique names', async () => {
    const TOOLS = (await fresh()).tools()
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length)
    for (const tool of TOOLS) {
      expect(tool.name).toMatch(/^[a-z][a-z_]{2,40}$/)
      expect(tool.description.length).toBeGreaterThan(20)
      expect(tool.input_schema.type).toBe('object')
      expect(tool.input_schema.additionalProperties).toBe(false)
      for (const key of tool.input_schema.required ?? []) expect(tool.input_schema.properties).toHaveProperty(key)
      expect(['read', 'view', 'operation']).toContain(tool.effect)
    }
    // Everything that changes the yard is marked as such, so a host can ask a person first.
    expect(TOOLS.filter((t) => t.effect === 'operation').map((t) => t.name)).toEqual(OPERATION_TOOLS.map((t) => t.name))
  })

  it('convert to the shapes the model APIs take', async () => {
    const TOOLS = (await fresh()).tools()
    const anthropic = toAnthropicTools(TOOLS)
    expect(Object.keys(anthropic[0]).sort()).toEqual(['description', 'input_schema', 'name'])
    const openai = toOpenAITools(TOOLS)
    expect(openai[0]).toMatchObject({ type: 'function', function: { name: TOOLS[0].name, parameters: { type: 'object' } } })
  })

  it('are offered through the host API', async () => {
    const { api, tools } = await fresh()
    expect(api.tools()).toEqual(tools())
    expect(await api.callTool('show_network')).toEqual({ ok: true, result: 'showing the network' })
  })

  it('say where it has been busy, and since when', async () => {
    const { api, callTool, config } = await fresh()
    expect(await callTool(api, 'busiest_spots', {})).toEqual({ ok: false, error: 'nothing is recorded yet' })
    const { runWorld } = await import('../store/replay')
    for (let i = 0; i < 1200; i++) runWorld(0.1)
    expect(await callTool(api, 'busiest_spots', { kind: 'forklift', site: 'WH-01' })).toMatchObject({
      ok: true,
      result: { from: expect.stringMatching(/^\d\d:\d\d$/), what: 'passes', kinds: expect.arrayContaining(['forklift']), spots: expect.arrayContaining([{ value: expect.any(Number), site: 'WH-01', near: { kind: expect.any(String), id: expect.stringMatching(/^WH-01/), name: expect.any(String) }, x: expect.any(Number), z: expect.any(Number) }]) },
    })
    expect(await callTool(api, 'busiest_spots', { kind: 'pallet' })).toMatchObject({ ok: false })
    config.features.busy = false
    expect(api.tools().some((tool) => tool.name === 'busiest_spots')).toBe(false)
    await expect(api.busiest()).rejects.toThrow('does not count')
  })

  it('read, find and point', async () => {
    const { api, world, useStore, callTool } = await fresh()
    const state = await callTool(api, 'get_state', {})
    expect(state).toMatchObject({ ok: true, result: { sites: expect.any(Array), trucks: expect.any(Array) } })
    // A site's bays in use, as the interface counts them.
    const { siteStats } = await import('../domains/warehouse/sim/view')
    const sites = (state as { ok: true; result: { sites: { id: never; docksInUse: number }[] } }).result.sites
    for (const site of sites) expect(site.docksInUse).toBe(siteStats(site.id).docked)

    const truck = world.trucks.find((t) => t.phase === 'working')!
    const found = (await callTool(api, 'find', { query: truck.id })) as { ok: true; result: { ref: { kind: string; id: string } }[] }
    expect(found.result[0].ref).toEqual({ kind: 'truck', id: truck.id })
    // Narrowed to a kind that does not match, the same words find nothing.
    expect(await callTool(api, 'find', { query: truck.id, kind: 'forklift' })).toEqual({ ok: true, result: [] })

    expect(await callTool(api, 'select', found.result[0].ref)).toEqual({ ok: true, result: 'selected' })
    expect(useStore.getState().selection).toEqual({ kind: 'truck', id: truck.id })
    expect(await callTool(api, 'clear_selection', undefined)).toEqual({ ok: true, result: 'cleared' })
    expect(useStore.getState().selection).toBeNull()

    expect(await callTool(api, 'go_to_site', { site: 'WH-04' })).toEqual({ ok: true, result: 'moved' })
    expect(useStore.getState().activeSite).toBe('WH-04')
  })

  it('answer a bad call instead of throwing', async () => {
    const { api, callTool } = await fresh()
    expect(await callTool(api, 'fly_to_the_moon', {})).toEqual({ ok: false, error: 'unknown tool: fly_to_the_moon' })
    expect(await callTool(api, 'select', { kind: 'truck', id: 'TRK-0000' })).toMatchObject({ ok: false, error: expect.stringContaining('use find') })
    expect(await callTool(api, 'select', { kind: 'dragon', id: '1' })).toMatchObject({ ok: false, error: expect.stringContaining('must be one of') })
    expect(await callTool(api, 'go_to_site', {})).toMatchObject({ ok: false, error: expect.stringContaining('"site" is required') })
    expect(await callTool(api, 'find', { query: 7 })).toMatchObject({ ok: false, error: expect.stringContaining('must be a string') })
    expect(await callTool(api, 'get_state', 'everything')).toMatchObject({ ok: false, error: expect.stringContaining('must be an object') })
    expect(await callTool(api, 'get_state', { verbose: true })).toMatchObject({ ok: false, error: expect.stringContaining('unknown field') })
  })

  it('send operator commands, and none at all from a read-only view', async () => {
    const { api, world, callTool, config } = await fresh()
    const dock = world.docks[0]
    expect(await callTool(api, 'set_dock_closed', { dock_id: dock.id, closed: true })).toMatchObject({ ok: true })
    expect(dock.closed).toBe(true)
    expect(await callTool(api, 'depart_truck_now', { truck_id: 'TRK-0000' })).toEqual({ ok: false, error: 'rejected: not_found' })

    config.features.actions = false
    // The commands are no longer on offer, and are refused all the same if asked for by name.
    expect(api.tools().some((tool) => tool.effect === 'operation')).toBe(false)
    expect(api.tools().length).toBeGreaterThan(5)
    expect(await callTool(api, 'set_dock_closed', { dock_id: dock.id, closed: false })).toEqual({ ok: false, error: 'rejected: forbidden' })
    expect(await api.command({ type: 'dock.setClosed', dockId: dock.id, closed: false })).toEqual({ ok: false, reason: 'forbidden' })
    expect(dock.closed).toBe(true)
    // Looking is still allowed.
    expect(await callTool(api, 'get_state', {})).toMatchObject({ ok: true })
  })
})

describe('features that are off', () => {
  it('are off for a host and an assistant too, not only for the buttons', async () => {
    const { api, useStore, callTool, config } = await fresh()
    config.features.interior = false
    config.features.tour = false
    expect(api.enterSite('WH-02')).toBe(false)
    expect(await callTool(api, 'enter_building', { site: 'WH-02' })).toEqual({ ok: false, error: 'cannot step inside that site' })
    api.setTour(true)
    expect(useStore.getState().tour).toBe(false)
    expect(useStore.getState().inside).toBeNull()
  })
})

describe('operation tools', () => {
  it('map one to one onto the contract’s commands', () => {
    expect(toCommand('set_dock_closed', { dock_id: 'WH-01:Bay 1', closed: true })).toEqual({ type: 'dock.setClosed', dockId: 'WH-01:Bay 1', closed: true })
    expect(toCommand('set_truck_held', { truck_id: 'TRK-1', held: false })).toEqual({ type: 'truck.setHeld', truckId: 'TRK-1', held: false })
    expect(toCommand('depart_truck_now', { truck_id: 'TRK-1' })).toEqual({ type: 'truck.departNow', truckId: 'TRK-1' })
    expect(toCommand('set_forklift_resting', { forklift_id: 'FL-07', resting: true })).toEqual({ type: 'forklift.setResting', forkliftId: 'FL-07', resting: true })
    expect(toCommand('get_state', {})).toBeNull()
    expect(() => toCommand('set_truck_held', { truck_id: 'TRK-1' })).toThrow('"held" is required')
  })
})
