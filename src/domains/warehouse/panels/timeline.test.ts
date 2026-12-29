import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// The timeline reads the world and its bay history, so each test loads its own.
async function fresh() {
  vi.resetModules()
  await import('../../../testing/warehouse')
  const { world } = await import('../sim/world')
  const { primeWorld, stepWorld } = await import('../sim/simulation')
  const history = await import('../sim/history')
  const { barsFor, short } = await import('./timeline')
  const { DockTimeline } = await import('./DockTimeline')
  primeWorld()
  history.seedHistory()
  const docks = world.docks.filter((d) => d.siteId === world.docks[0].siteId)
  const draw = (legend?: boolean) => renderToStaticMarkup(createElement(DockTimeline, { docks, legend }))
  return { world, stepWorld, history, barsFor, short, draw }
}

/** The class list of the clock label that reads `time`. */
const labelClasses = (html: string, time: string) => {
  const m = new RegExp(`<span class="([^"]*)"[^>]*>${time}</span>`).exec(html)
  return m ? m[1].split(' ') : null
}

describe('the dock timeline', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it("shows a truck's whole id on a bar wide enough for it, else its running number, and the id to screen readers", () => {
    expect(ctx.short('TRK-2051')).toBe('2051')
    expect(ctx.short('NL12')).toBe('12')
    // Ids that are not a prefix and a number stay whole.
    for (const id of ['NOID', '3f2a-9b1c', 'TRK-20-51', '2051']) expect(ctx.short(id)).toBe(id)
    const bars = [...ctx.draw().matchAll(/<button[^>]*aria-label="(TRK-(\d+)) ·[^"]*"[^>]*>([\s\S]*?)<\/button>/g)]
    expect(bars.length).toBeGreaterThan(3)
    // Bare numbers read like years: "TRK-2051" where the bar has room (a container query on the bar), "2051" where not.
    // A booked bar's id sits on a patch 4 px wider than its text, so it needs 4 px more: at 64 px it showed "TRK-20…".
    const booked = bars.filter(([, , , inner]) => inner.includes('timeline-bar--booked'))
    expect(booked.length).toBeGreaterThan(0)
    for (const [, id, number, inner] of bars) {
      const room = inner.includes('timeline-bar--booked') ? 68 : 64
      expect(inner).toContain(`<span class="hidden @min-[${room}px]:inline">${id}</span>`)
      expect(inner).toContain(`<span class="@min-[${room}px]:hidden">${number}</span>`)
    }
  })

  it("shows whole ids for a bay's trucks that share a number", () => {
    const { world, history, barsFor } = ctx
    const dock = world.docks[0]
    const visits = history.visitsOf(dock.id) as import('../sim/history').Visit[]
    const base = { carrier: visits[0].carrier, flow: 'inbound' as const, pallets: 4, total: 4 }
    visits.unshift({ ...base, truckId: 'NL-12', start: world.clock - 60, end: world.clock - 50 }, { ...base, truckId: 'CV-12', start: world.clock - 45, end: world.clock - 40 })
    const tags = new Map(barsFor(dock, world.clock).map((b) => [b.label, b.tag]))
    expect(tags.get('NL-12')).toBe('NL-12')
    expect(tags.get('CV-12')).toBe('CV-12')
    // The others keep their numbers.
    const others = [...tags].filter(([id]) => id.startsWith('TRK-'))
    expect(others.length).toBeGreaterThan(0)
    for (const [id, tag] of others) expect(tag).toBe(id.slice(4))
  })

  it('draws a truck reversing in on its bay, as the counts call it docked, until its load is done', () => {
    const { world, history, barsFor } = ctx
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    const dock = world.docks.find((d) => d.id === truck.dockId)!
    const bars = () => barsFor(dock, world.clock).filter((b) => b.label === truck.id)
    expect(bars().map((b) => b.kind)).toEqual(['booked'])
    Object.assign(truck, { phase: 'docking', leg: 2, s: 0 })
    history.recordHistory()
    const [bar] = bars()
    expect(bars()).toHaveLength(1)
    expect(bar.kind).toBe('now')
    expect(bar.ref).toEqual({ kind: 'truck', id: truck.id })
    expect(bar.to - world.clock).toBeGreaterThan(truck.total * history.MINUTES_PER_PALLET)
  })

  it('says what the fills mean, unless the panel shows the key itself', () => {
    const words = ['On the bay', 'Booked', 'Left', 'Colour shows the carrier']
    const html = ctx.draw()
    for (const w of words) expect(html).toContain(w)
    expect(ctx.draw(false)).not.toContain('Colour shows the carrier')
  })

  it('leaves out a half hour the "now" label would cover, wider on a phone', () => {
    const { world, draw } = ctx
    // 10 minutes before the half hour: hidden everywhere.
    world.clock = 9 * 60 + 20
    expect(labelClasses(draw(), '09:30')).toContain('invisible')
    // 15 minutes before: shown on a desktop, where the label is smaller, hidden on a phone.
    world.clock = 9 * 60 + 15
    const near = labelClasses(draw(), '09:30')!
    expect(near).not.toContain('invisible')
    expect(near).toContain('phone:invisible')
    // 20 minutes before: shown everywhere.
    world.clock = 9 * 60 + 10
    const far = labelClasses(draw(), '09:30')!
    expect(far).not.toContain('invisible')
    expect(far).not.toContain('phone:invisible')
  })

  it('opens a truck that has left while it is still about, and its bay once it is gone', () => {
    const { world, stepWorld, history, barsFor } = ctx
    const truck = world.trucks.find((t) => t.phase === 'working')!
    const { id, dockId } = truck
    for (let i = 0; i < 9000 && world.trucks.some((t) => t.id === id && t.phase === 'working'); i++) {
      stepWorld(0.1)
      history.recordHistory()
    }
    const dock = world.docks.find((d) => d.id === dockId)!
    const left = () => barsFor(dock, world.clock).find((b) => b.label === id && b.kind === 'past')!
    expect(world.trucks.some((t) => t.id === id)).toBe(true)
    expect(left().ref).toEqual({ kind: 'truck', id })

    world.trucks.splice(
      world.trucks.findIndex((t) => t.id === id),
      1,
    )
    expect(left().ref).toEqual({ kind: 'dock', id: dockId })
  })
})
