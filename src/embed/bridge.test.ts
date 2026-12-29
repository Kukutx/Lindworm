import { beforeAll, describe, expect, it, vi } from 'vitest'

// The host API moves the camera, which measures the window; give it one.
beforeAll(() => {
  vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
})

async function fresh() {
  vi.resetModules()
  await import('../testing/warehouse')
  const { primeWorld, stepWorld } = await import('../domains/warehouse/sim/simulation')
  const { world } = await import('../domains/warehouse/sim/world')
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
    // A truck is on site or on its way, never both.
    for (const site of state.sites) {
      const somewhere = world.trucks.filter((t) => t.siteId === site.id && t.phase !== 'scheduled' && t.phase !== 'departing').length
      expect(site.trucksOnSite + site.trucksInbound).toBeLessThanOrEqual(somewhere)
    }
    // Bays in use are those the interface shows as in use ("Truck bays 2 / 4 in use"): a truck docked or reversing in.
    const { siteStats } = await import('../domains/warehouse/sim/view')
    for (const site of state.sites) {
      expect(site.docksInUse).toBe(siteStats(site.id).docked)
      expect(site.docksInUse).toBeLessThanOrEqual(site.docksBusy)
    }
    const coming = world.trucks.find((t) => t.phase === 'enroute' || t.phase === 'gate')!
    const at = () => summarise().sites.find((s) => s.id === coming.siteId)!
    const was = at()
    // A truck still on its way has its bay booked: busy, not yet in use.
    expect(world.docks.find((d) => d.id === coming.dockId)?.truckId).toBe(coming.id)
    coming.phase = 'docking'
    expect(at()).toMatchObject({ trucksOnSite: was.trucksOnSite + 1, trucksInbound: was.trucksInbound - 1, docksInUse: was.docksInUse + 1, docksBusy: was.docksBusy })
    // How start-up went, for a host that draws no notices of its own.
    expect(state.startup).toEqual({ finished: false, config: 'none', skipped: [] })
    // A copy: a host that changes what it was handed changes nothing in the view.
    const { startupState } = await import('../app/startup')
    startupState.skipped.push('./late.js')
    const later = summarise().startup
    expect(later.skipped).toEqual(['./late.js'])
    later.skipped.push('./other.js')
    expect(startupState.skipped).toEqual(['./late.js'])
    startupState.skipped.length = 0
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

  it('answers messages only from its parent frame, and only on a trusted origin', async () => {
    vi.resetModules()
    await import('../testing/warehouse')
    const listeners: ((e: MessageEvent) => void)[] = []
    const posted: [unknown, string][] = []
    const parent = {
      postMessage: (message: unknown, origin: string) => posted.push([message, origin]),
      // A parent on another origin: reading its location throws, as a browser's does.
      get location(): Location {
        throw new Error('cross-origin frame')
      },
    }
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900, parent, addEventListener: (type: string, fn: (e: MessageEvent) => void) => type === 'message' && listeners.push(fn), removeEventListener: () => {} })
    vi.stubGlobal('location', { origin: 'https://yard.example.com' })
    try {
      const { primeWorld } = await import('../domains/warehouse/sim/simulation')
      primeWorld()
      const { config } = await import('../app/config')
      config.embedOrigins = ['https://erp.example.com']
      const { installBridge, BRIDGE_VERSION } = await import('./bridge')
      const remove = installBridge()
      posted.length = 0
      const ask = (origin: string, source: unknown = parent) => listeners[0]({ origin, source, data: { waretrack: BRIDGE_VERSION, id: 1, method: 'getState', params: [] } } as unknown as MessageEvent)
      const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

      ask('https://evil.example.com')
      ask('https://erp.example.com.evil.net')
      ask('null')
      // The right origin, but another frame on the page.
      ask('https://erp.example.com', {})
      await flush()
      expect(posted).toEqual([])

      ask('https://erp.example.com')
      await flush()
      expect(posted).toHaveLength(1)
      expect(posted[0][1]).toBe('https://erp.example.com')
      expect(posted[0][0]).toMatchObject({ id: 1, ok: true })
      remove()
    } finally {
      vi.unstubAllGlobals()
      vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    }
  })
})
