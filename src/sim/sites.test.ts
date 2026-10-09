import { describe, expect, it, vi } from 'vitest'

async function fresh() {
  vi.resetModules()
  const sites = await import('../data/sites')
  const worldModule = await import('./world')
  const { primeWorld, stepWorld } = await import('./simulation')
  const { computeAlerts } = await import('./alerts')
  const { searchWorld } = await import('./search')
  return { ...sites, ...worldModule, primeWorld, stepWorld, computeAlerts, searchWorld }
}

/** What identifies every entity of a site, to compare one build of the world with another. */
const fingerprint = (world: Awaited<ReturnType<typeof fresh>>['world'], site: string) => ({
  docks: world.docks.filter((d) => d.siteId === site).map((d) => d.id),
  chargers: world.chargers.filter((c) => c.siteId === site).map((c) => c.id),
  forklifts: world.forklifts.filter((f) => f.siteId === site).map((f) => f.id),
  pallets: world.pallets.filter((p) => p.siteId === site).map((p) => p.id),
})

describe('a deployment with some of the sites', () => {
  it('has every site by default', async () => {
    const { world, SITE_ORDER, ALL_SITES, SITE_BLOCKS } = await fresh()
    expect(SITE_ORDER).toEqual([...ALL_SITES])
    expect(SITE_BLOCKS.size).toBe(5)
    expect(new Set(world.docks.map((d) => d.siteId)).size).toBe(5)
  })

  it('builds the world for the sites it has, and only those', async () => {
    const full = await fresh()
    const everything = { 'WH-02': fingerprint(full.world, 'WH-02'), 'WH-05': fingerprint(full.world, 'WH-05') }

    const { world, enableSites, resetWorld, SITE_ORDER, SITE_BLOCKS, hasSite } = await fresh()
    enableSites(['WH-05', 'WH-02'])
    resetWorld()

    // In the build's own order, whatever order they were asked for in.
    expect(SITE_ORDER).toEqual(['WH-02', 'WH-05'])
    expect(SITE_BLOCKS.size).toBe(2)
    expect(hasSite('WH-02')).toBe(true)
    expect(hasSite('WH-01')).toBe(false)

    for (const list of [world.docks, world.chargers, world.forklifts, world.pallets, world.trucks, world.containers]) {
      expect(list.every((item: { siteId: string }) => SITE_ORDER.includes(item.siteId as never))).toBe(true)
    }
    expect(world.docks.length).toBeGreaterThan(0)
    // Nothing in the feed about a site that is not there.
    expect(world.events.every((e) => SITE_ORDER.includes(e.params.site as never))).toBe(true)

    // An entity has the same id whichever sites are switched on: a backend's ids keep meaning the same thing.
    expect(fingerprint(world, 'WH-02')).toEqual(everything['WH-02'])
    expect(fingerprint(world, 'WH-05')).toEqual(everything['WH-05'])
    // Truck slots are packed: the scene draws slot n from world.trucks[n].
    expect(world.trucks.map((t) => t.slot)).toEqual(world.trucks.map((_, i) => i))
  })

  it('runs, alerts and searches within those sites', async () => {
    const { world, enableSites, resetWorld, primeWorld, stepWorld, computeAlerts, searchWorld, SITE_ORDER } = await fresh()
    enableSites(['WH-03'])
    resetWorld()
    primeWorld()
    const gone = new Set<string>()
    world.onTruckGone = (id) => gone.add(id)
    for (let i = 0; i < 9000; i++) stepWorld(0.1)

    expect(SITE_ORDER).toEqual(['WH-03'])
    expect(gone.size).toBeGreaterThan(2)
    expect(world.trucks.every((t) => t.siteId === 'WH-03')).toBe(true)
    expect(computeAlerts().every((a) => a.siteId === null || a.siteId === 'WH-03')).toBe(true)
    expect(searchWorld('WH-0', 20, 'site').map((hit) => hit.ref.id)).toEqual(['WH-03'])
    expect(searchWorld('WH-0', 50).every((hit) => hit.ref.id.includes('WH-03') || hit.text.includes('WH-03') || hit.ref.kind === 'forklift')).toBe(true)
  })

  it('keeps every site when asked for none it knows', async () => {
    const { enableSites, ALL_SITES } = await fresh()
    expect(enableSites([])).toEqual([...ALL_SITES])
    expect(enableSites(['WH-99', 'moon'])).toEqual([...ALL_SITES])
  })

  it('rebuilds the same opening scene every time', async () => {
    const { world, resetWorld, primeWorld, stepWorld } = await fresh()
    primeWorld()
    const opening = JSON.stringify(world.trucks.map((t) => [t.id, t.phase, t.done]))
    for (let i = 0; i < 2000; i++) stepWorld(0.1)
    expect(JSON.stringify(world.trucks.map((t) => [t.id, t.phase, t.done]))).not.toBe(opening)
    resetWorld()
    primeWorld()
    expect(JSON.stringify(world.trucks.map((t) => [t.id, t.phase, t.done]))).toBe(opening)
    expect(world.clock).toBe(9 * 60 + 40)
  })
})
