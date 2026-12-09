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

  it('calls the built-in simulation a demo, and only a backend live', async () => {
    const { SimClock } = await import('./SimClock')
    const demo = ctx.draw(SimClock)
    expect(demo).toContain('>Demo<')
    expect(demo).not.toContain('>Live<')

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
    expect(dockStatus(dock).label).toBe('Booked')

    const html = ctx.draw(OpsPanel)
    const row = html.slice(html.indexOf(`>${dock.label}<`), html.indexOf('</button>', html.indexOf(`>${dock.label}<`)))
    expect(row).toContain('>Booked<')
    expect(row).toContain(truck.id)
    expect(row).not.toContain('Available')
    expect(row).not.toContain('No truck assigned')

    // A bay with nothing booked says so in the card's words.
    const free = world.docks.find((d) => d.siteId === site && !d.truckId)
    if (free) {
      const at = html.indexOf(`>${free.label}<`)
      expect(html.slice(at, html.indexOf('</button>', at))).toContain(dockSummary(free))
    }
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

describe('site status', () => {
  beforeEach(() => vi.resetModules())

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

    for (const link of ['offline', 'connecting'] as const) {
      world.link = link
      expect(siteStatus([], 'WH-01')).toEqual({ label: 'Status unknown', tone: 'grey' })
    }
  })
})
