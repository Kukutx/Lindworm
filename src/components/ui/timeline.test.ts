import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The timeline reads the world and its bay history, so each test loads its own.
async function fresh() {
  vi.resetModules()
  const { world } = await import('../../sim/world')
  const { primeWorld, stepWorld } = await import('../../sim/simulation')
  const history = await import('../../sim/history')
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

  it("shows a truck's running number on its bar and its full id to screen readers", () => {
    expect(ctx.short('TRK-2051')).toBe('2051')
    expect(ctx.short('NOID')).toBe('NOID')
    const bars = [...ctx.draw().matchAll(/<button[^>]*aria-label="(TRK-(\d+)) ·[^"]*"[^>]*>([\s\S]*?)<\/button>/g)]
    expect(bars.length).toBeGreaterThan(3)
    for (const [, , number, inner] of bars) expect(inner.replace(/<[^>]+>/g, '').trim()).toBe(number)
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
