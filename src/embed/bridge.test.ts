import { beforeAll, describe, expect, it, vi } from 'vitest'

// The host API moves the camera, which measures the window; give it one.
beforeAll(() => {
  vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
})

async function fresh() {
  vi.resetModules()
  const { primeWorld, stepWorld } = await import('../sim/simulation')
  const { world } = await import('../sim/world')
  const { useStore } = await import('../store/useStore')
  const bridge = await import('./bridge')
  primeWorld()
  return { world, stepWorld, useStore, ...bridge }
}

describe('host API', () => {
  it('summarises the yard in plain data', async () => {
    const { world, summarise, BRIDGE_VERSION } = await fresh()
    const state = summarise()
    expect(state.version).toBe(BRIDGE_VERSION)
    expect(state.clock).toMatch(/^\d\d:\d\d$/)
    expect(state.source).toBe('demo')
    expect(state.sites).toHaveLength(5)
    expect(state.docks).toHaveLength(world.docks.length)
    expect(state.forklifts).toHaveLength(world.forklifts.length)
    // Only trucks that are actually somewhere, with a machine-readable status.
    expect(state.trucks.length).toBe(world.trucks.filter((t) => t.phase !== 'scheduled').length)
    for (const t of state.trucks) expect(['enroute', 'gate', 'docking', 'working', 'departing']).toContain(t.status)
    for (const site of state.sites) {
      expect(site.fillPercent).toBeGreaterThanOrEqual(0)
      expect(site.fillPercent).toBeLessThanOrEqual(100)
      expect(site.docksBusy).toBeLessThanOrEqual(site.docksTotal)
    }
    // It is what a host or a model would be handed: it must survive JSON untouched.
    expect(JSON.parse(JSON.stringify(state))).toEqual(state)
  })

  it('selects what exists and refuses what does not', async () => {
    const { world, useStore, createHostApi } = await fresh()
    const { api } = createHostApi()
    const truck = world.trucks.find((t) => t.phase === 'working')!

    expect(api.select({ kind: 'truck', id: truck.id })).toBe(true)
    expect(useStore.getState().selection).toEqual({ kind: 'truck', id: truck.id })
    expect(useStore.getState().activeSite).toBe(truck.siteId)

    expect(api.select({ kind: 'truck', id: 'TRK-0000' })).toBe(false)
    expect(api.select({ kind: 'spaceship', id: '1' } as never)).toBe(false)
    expect(api.select('truck:TRK-2051' as never)).toBe(false)
    expect(useStore.getState().selection).toEqual({ kind: 'truck', id: truck.id })

    expect(api.select(null)).toBe(true)
    expect(useStore.getState().selection).toBeNull()
  })

  it('moves between sites and the network, ignoring unknown ones', async () => {
    const { useStore, createHostApi } = await fresh()
    const { api } = createHostApi()
    expect(api.goToSite('WH-04')).toBe(true)
    expect(useStore.getState().activeSite).toBe('WH-04')
    expect(api.goToSite('WH-99' as never)).toBe(false)
    expect(api.enterSite('nowhere' as never)).toBe(false)
    expect(useStore.getState().activeSite).toBe('WH-04')
    api.showNetwork()
    expect(useStore.getState().overview).toBe(true)
  })

  it('ignores settings it does not know', async () => {
    const { useStore, createHostApi } = await fresh()
    const { api } = createHostApi()
    api.setTheme('dark')
    api.setTheme('sepia' as never)
    expect(useStore.getState().theme).toBe('dark')
    api.setLens('isometric')
    api.setLens('fisheye' as never)
    expect(useStore.getState().projection).toBe('isometric')
    api.setLanguage('zh')
    api.setLanguage('fr' as never)
    expect(useStore.getState().lang).toBe('zh')
  })

  it('passes commands to whoever owns the world and reports the answer', async () => {
    const { world, createHostApi } = await fresh()
    const { api } = createHostApi()
    const dock = world.docks[0]
    await expect(api.command({ type: 'dock.setClosed', dockId: dock.id, closed: true })).resolves.toEqual({ ok: true })
    expect(dock.closed).toBe(true)
    await expect(api.command({ type: 'truck.departNow', truckId: 'TRK-0000' })).resolves.toEqual({ ok: false, reason: 'not_found' })
  })

  it('tells subscribers, and stops when they unsubscribe', async () => {
    const { createHostApi } = await fresh()
    const { api, emit } = createHostApi()
    const seen: unknown[] = []
    const off = api.on('selection', (ref) => seen.push(ref))
    emit('selection', { kind: 'dock', id: 'WH-01:Bay 1' })
    off()
    emit('selection', null)
    expect(seen).toEqual([{ kind: 'dock', id: 'WH-01:Bay 1' }])
  })

  it('trusts only its own origin and the ones it was built to trust', async () => {
    const { trusted } = await fresh()
    const own = 'https://view.example.com'
    const allowed = ['https://erp.example.com']
    expect(trusted(own, own, allowed)).toBe(true)
    expect(trusted('https://erp.example.com', own, allowed)).toBe(true)
    expect(trusted('https://evil.example.com', own, allowed)).toBe(false)
    // An origin is matched whole: no prefixes, no sub-domains, no other scheme.
    expect(trusted('https://erp.example.com.evil.net', own, allowed)).toBe(false)
    expect(trusted('http://erp.example.com', own, allowed)).toBe(false)
    expect(trusted('null', own, allowed)).toBe(false)
    expect(trusted('https://anything.example', own, [])).toBe(false)
  })
})
