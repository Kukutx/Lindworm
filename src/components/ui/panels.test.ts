import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Each test draws panels over a world of its own.
async function fresh() {
  vi.resetModules()
  const { world } = await import('../../sim/world')
  const { primeWorld } = await import('../../sim/simulation')
  const source = await import('../../sim/source')
  const { useStore } = await import('../../store/useStore')
  primeWorld()
  const draw = (component: FunctionComponent) => renderToStaticMarkup(createElement(component))
  return { world, useStore, draw, ...source }
}

describe('what the panels claim', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('counts a truck reversing into its bay on site, not also on the way', async () => {
    const { KpiCards } = await import('./KpiCards')
    const { world, useStore, draw } = ctx
    const truck = world.trucks.find((t) => t.siteId === useStore.getState().activeSite && (t.phase === 'enroute' || t.phase === 'gate'))!
    const count = (html: string) => {
      const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      return { onSite: Number(text.match(/Docked trucks (\d+)/)![1]), onTheWay: Number(text.match(/(\d+) inbound/)![1]) }
    }
    const before = count(draw(KpiCards))
    truck.phase = 'docking'
    expect(count(draw(KpiCards))).toEqual({ onSite: before.onSite + 1, onTheWay: before.onTheWay - 1 })

    // The overview's "inbound", its own and each site's, adds up to the network's KPI.
    const { NetworkDetail } = await import('../warehouse/details')
    Object.assign(useStore.getInitialState(), { overview: true })
    const network = draw(NetworkDetail).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const perSite = [...network.matchAll(/\d+ docked · (\d+) inbound(?! ·)/g)].map((m) => Number(m[1]))
    const onTheWay = count(draw(KpiCards)).onTheWay
    expect(perSite).toHaveLength(5)
    expect(perSite.reduce((a, b) => a + b, 0)).toBe(onTheWay)
    expect(Number(network.match(/\d+ docked · (\d+) inbound · \d+ forklifts? working/)![1])).toBe(onTheWay)
    // And its "docked", the truck reversing in included, is the network's KPI: no truck is left out.
    expect(Number(network.match(/(\d+) docked · \d+ inbound · \d+ forklifts? working/)![1])).toBe(count(draw(KpiCards)).onSite)
    // So is the top bar's.
    const { TopBar } = await import('./TopBar')
    expect(Number(draw(TopBar).match(/\d+ sites · (\d+) docked/)![1])).toBe(count(draw(KpiCards)).onSite)
  })

  it("names a forklift's rest by what it will do, and offers none that would end at once", async () => {
    const { ForkliftDetail } = await import('../warehouse/details')
    const f = ctx.world.forklifts[0]
    const offer = () => {
      const text = renderToStaticMarkup(createElement(ForkliftDetail, { forklift: f })).replace(/<[^>]+>/g, ' ')
      return ['Send to charger', 'Charge to full', 'Put back on call'].filter((label) => text.includes(label))
    }
    Object.assign(f, { state: 'toWork', resting: false, battery: 60 })
    expect(offer()).toEqual(['Send to charger'])
    Object.assign(f, { state: 'charging', resting: false, battery: 60 })
    expect(offer()).toEqual(['Charge to full'])
    Object.assign(f, { state: 'charging', resting: true, battery: 60 })
    expect(offer()).toEqual(['Put back on call'])
    Object.assign(f, { state: 'charging', resting: false, battery: 100 })
    expect(offer()).toEqual([])
    // On its way back to the charger it will charge there anyway: the rest keeps it there until full.
    Object.assign(f, { state: 'toCharger', resting: false, battery: 60 })
    expect(offer()).toEqual(['Charge to full'])
    Object.assign(f, { state: 'toCharger', resting: false, battery: 100 })
    expect(offer()).toEqual([])
  })

  it('a tab the deployment does not offer shows the first, which keeps the Tab stop', async () => {
    const { config } = await import('../../app/config')
    const { OpsPanel } = await import('./OpsPanel')
    const { useStore, draw } = ctx
    config.features.timeline = false
    Object.assign(useStore.getInitialState(), { tab: 'timeline' })
    const html = draw(OpsPanel)
    expect(html).not.toContain('ops-tab-timeline')
    expect(html).toMatch(/id="ops-tab-docks" role="tab" aria-selected="true"[^>]*tabindex="0"/)
    expect(html).toContain('aria-labelledby="ops-tab-docks"')
  })

  it('the operations tabs are one Tab stop, and the list says which tab it is', async () => {
    const { OpsPanel } = await import('./OpsPanel')
    const { useStore, draw } = ctx
    Object.assign(useStore.getInitialState(), { tab: 'trucks' })
    const html = draw(OpsPanel)
    expect(html).toContain('role="tablist"')
    expect(html.match(/role="tab"/g)!.length).toBeGreaterThan(2)
    // The shown tab alone is in the Tab order; the arrow keys reach the others.
    expect(html.match(/role="tab"[^>]*tabindex="0"/g)).toEqual([expect.stringContaining('aria-selected="true"')])
    expect(html).toMatch(/id="ops-tab-trucks" role="tab" aria-selected="true"/)
    expect(html).toContain('id="ops-panel" role="tabpanel" aria-labelledby="ops-tab-trucks"')
    // Its rows sit in a box of their own, which marks the list while more lies below to fade it out.
    expect(html).toMatch(/id="ops-panel"[^>]*class="[^"]*fade-more[^"]*relative[^"]*"><div class="flex flex-col">/)
  })

  it('lists every site in the network overview, not the last one opened', async () => {
    const { OpsPanel } = await import('./OpsPanel')
    const { ShipmentTracker } = await import('./ShipmentTracker')
    const { world, useStore, draw } = ctx
    // Drawing on the server reads the store's initial state, so that is the state these draws see.
    const show = (state: { overview?: boolean; tab?: 'docks' | 'timeline' }) => Object.assign(useStore.getInitialState(), state)
    const active = useStore.getState().activeSite
    // The site last opened has nothing going on; the others do.
    for (const tr of world.trucks) if (tr.siteId === active) tr.phase = 'scheduled'
    show({ tab: 'docks' })

    expect(draw(ShipmentTracker)).toContain('No active shipments at this site')
    expect(draw(OpsPanel)).toContain(world.sites[active].name)

    show({ overview: true })
    const panel = draw(OpsPanel)
    expect(panel).toContain('5 sites')
    expect(panel).not.toContain(world.sites[active].name)
    expect(panel).toContain(`/${world.docks.length}<`)
    for (const id of new Set(world.docks.map((d) => d.siteId))) expect(panel).toContain(`>${id}<`)
    expect(draw(ShipmentTracker)).not.toContain('No active shipments')

    // The timeline names each site once above its bays, which share labels across sites.
    show({ tab: 'timeline' })
    const heads = draw(OpsPanel).match(/absolute bottom-0[^>]*>WH-\d+</g) ?? []
    expect(heads).toHaveLength(new Set(world.docks.map((d) => d.siteId)).size)
    show({ overview: false })
    expect(draw(OpsPanel).match(/absolute bottom-0[^>]*>WH-\d+</g)).toBeNull()
  })

  it('gives a truck reversing in the same word on its bay as on itself, and does not repeat it', async () => {
    const { dockStatus, truckStatus } = await import('../../sim/view')
    const { OpsPanel } = await import('./OpsPanel')
    const { world, useStore, draw } = ctx
    const dock = world.docks.find((d) => d.siteId === useStore.getState().activeSite && d.truckId)!
    const truck = world.trucks.find((t) => t.id === dock.truckId)!
    truck.phase = 'docking'
    expect(dockStatus(dock).label).toBe(truckStatus(truck).label)
    for (const tab of ['docks', 'trucks'] as const) {
      Object.assign(useStore.getInitialState(), { tab })
      const html = draw(OpsPanel)
      expect(html.split(truckStatus(truck).label).length - 1).toBe(1)
      expect(html.toLowerCase().split('docking').length - 1).toBe(1)
    }
  })

  it('keeps the minutes left whole on the shipment card, beside the state', async () => {
    const { ShipmentTracker } = await import('./ShipmentTracker')
    const { truckMinutesLeft } = await import('../../sim/view')
    const { world, draw } = ctx
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    const html = draw(ShipmentTracker)
    const left = `${truckMinutesLeft(truck)} min left`
    // Its own element, not the tail of a line that is cut off.
    expect(html).toMatch(new RegExp(`<span class="[^"]*">${left}</span>`))
    expect(html).toContain(`>${truck.siteId} · `)
  })

  it('calls the built-in simulation a demo, and only a backend live', async () => {
    const { SimClock } = await import('./SimClock')
    const demo = ctx.draw(SimClock)
    expect(demo).toContain('>Demo<')
    expect(demo).not.toContain('>Live<')
    // Not in the green that means a backend is up.
    expect(demo).not.toContain('bg-ok-bg')

    ctx.setWorldSource({ ...ctx.demoSource, name: 'live', live: true })
    ctx.world.link = 'live'
    expect(ctx.draw(SimClock)).toContain('>Live<')
  })

  it('gives a booked bay the same state in the ops panel as on its own card', async () => {
    const { OpsPanel } = await import('./OpsPanel')
    const { dockStatus, dockSummary } = await import('../../sim/view')
    const { world } = ctx
    const site = ctx.useStore.getState().activeSite
    const truck = world.trucks.find((t) => t.siteId === site && t.phase === 'enroute')!
    const dock = world.docks.find((d) => d.id === truck.dockId)!
    expect(dock.truckId).toBe(truck.id)
    expect(dockStatus(dock)).toEqual({ label: 'Booked', tone: 'blue' })

    const html = ctx.draw(OpsPanel)
    const row = html.slice(html.indexOf(`>${dock.label}<`), html.indexOf('</button>', html.indexOf(`>${dock.label}<`)))
    expect(row).toContain('>Booked<')
    expect(row).toContain(truck.id)
    expect(row).not.toContain('Available')
    expect(row).not.toContain('No truck assigned')
    // Once: its bay row says it is coming, so it is not listed again below the bays.
    expect(html.split(truck.id).length - 1).toBe(1)

    // A bay with nothing booked says so in the card's words.
    const free = world.docks.find((d) => d.siteId === site && !d.truckId)
    if (free) {
      const at = html.indexOf(`>${free.label}<`)
      expect(html.slice(at, html.indexOf('</button>', at))).toContain(dockSummary(free))
    }

    // Closed with a truck still booked: the bay says it is closed, and still names the truck.
    dock.closed = true
    expect(dockStatus(dock)).toEqual({ label: 'Closed', tone: 'red' })
    const closed = ctx.draw(OpsPanel)
    const closedRow = closed.slice(closed.indexOf(`>${dock.label}<`), closed.indexOf('</button>', closed.indexOf(`>${dock.label}<`)))
    expect(closedRow).toContain('>Closed<')
    expect(closedRow).toContain(truck.id)
  })

  it('shows who is signed in without a menu that opens nothing', async () => {
    const { TopBar } = await import('./TopBar')
    const html = ctx.draw(TopBar)
    const at = html.indexOf('Alex Chen')
    expect(at).toBeGreaterThan(0)
    // The nearest control opened before the name is not one that wraps it.
    const before = html.slice(0, at)
    expect(before.lastIndexOf('<button')).toBeLessThan(before.lastIndexOf('</button>'))
  })
})

describe('search results', () => {
  it('say when nothing matched, in the reader’s language', async () => {
    vi.resetModules()
    const { SearchResults } = await import('./TopBar')
    const { setLang } = await import('../../i18n')
    const { searchWorld } = await import('../../sim/search')
    const draw = (q: string) => renderToStaticMarkup(createElement(SearchResults, { q, hits: searchWorld(q), cursor: 0, onChoose: () => {}, onCursor: () => {} }))

    expect(draw(' zzzz ')).toContain('No results for “zzzz”')
    expect(draw('WH-01')).not.toContain('No results')
    expect(draw('WH-01')).toContain('WH-01')
    setLang('zh')
    expect(draw('zzzz')).toContain('没有与“zzzz”匹配的结果')
    setLang('en')
  })
})

describe('site status', () => {
  beforeEach(() => vi.resetModules())

  it('keeps amber for what asks someone to act; work going ahead is blue', async () => {
    const { world } = await import('../../sim/world')
    const { truckStatus, forkliftStatus, chargerStatus } = await import('../../sim/view')
    const truck = { ...world.trucks[0], phase: 'gate' as const, held: false }
    expect(truckStatus(truck)).toEqual({ label: 'At gate', tone: 'blue' })
    expect(truckStatus({ ...truck, held: true })).toEqual({ label: 'Held at gate', tone: 'amber' })
    const forklift = world.forklifts[0]
    const charger = world.chargers.find((c) => c.forkliftId === forklift.id)!
    Object.assign(forklift, { state: 'charging', battery: 60 })
    expect(forkliftStatus(forklift)).toEqual({ label: 'Charging', tone: 'blue' })
    expect(chargerStatus(charger)).toEqual({ label: 'Charging', tone: 'blue' })
    forklift.battery = 100
    expect(forkliftStatus(forklift).tone).toBe('grey')
    expect(chargerStatus(charger)).toEqual({ label: 'Docked', tone: 'green' })
  })

  it('comes from the site’s own alerts and the link, not a constant', async () => {
    const { world } = await import('../../sim/world')
    const { siteStatus } = await import('../../sim/view')
    const alert = (severity: 'critical' | 'warning' | 'info', siteId: 'WH-01' | 'WH-02') => ({ id: `${severity}:${siteId}`, code: 'custom' as const, severity, params: {}, ref: null, siteId, since: 0 })

    expect(siteStatus([], 'WH-01')).toEqual({ label: 'Operational', tone: 'green' })
    // A closed bay is a notice, not a problem.
    expect(siteStatus([alert('info', 'WH-01')], 'WH-01').tone).toBe('green')
    expect(siteStatus([alert('warning', 'WH-01')], 'WH-01')).toEqual({ label: 'Needs attention', tone: 'amber' })
    expect(siteStatus([alert('warning', 'WH-01'), alert('critical', 'WH-01')], 'WH-01')).toEqual({ label: 'Action needed', tone: 'red' })
    // Another site's trouble is not this one's; the network has all of it.
    expect(siteStatus([alert('critical', 'WH-02')], 'WH-01').tone).toBe('green')
    expect(siteStatus([alert('critical', 'WH-02')]).tone).toBe('red')
    // Low stock is a reorder task shown on the inventory row, not trouble at the site.
    const low = { ...alert('warning', 'WH-01'), id: 'low:WH-01:helmet', code: 'stock.low' as const }
    expect(siteStatus([low], 'WH-01')).toEqual({ label: 'Operational', tone: 'green' })
    expect(siteStatus([low]).tone).toBe('green')

    for (const link of ['offline', 'connecting'] as const) {
      world.link = link
      expect(siteStatus([], 'WH-01')).toEqual({ label: 'Status unknown', tone: 'grey' })
    }
  })
})
