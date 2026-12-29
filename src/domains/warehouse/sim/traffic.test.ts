import { describe, expect, it, vi } from 'vitest'
import { resolveConfig, type LindwormConfig } from '../../../app/config'
import { BUILDINGS } from '../data/layout'
import type { Truck } from '../types'

/** Half an hour of the demo as it runs: six hours of the yard's clock. */
const SECONDS = 1800

type Sites = NonNullable<LindwormConfig['sites']>

async function yard(sites: Sites) {
  vi.resetModules()
  const { setUpSites } = await import('../setUp')
  expect(setUpSites(resolveConfig({ sites }, {}, ''))).toEqual([])
  const { world } = await import('./world')
  const { primeWorld, stepWorld } = await import('./simulation')
  primeWorld()
  return { world, stepWorld }
}

/** Whether two trucks, 2.5 m wide and 8.8 m long, stand in each other. */
const ALONG = [-3.1, 0, 3.1]
const touching = (a: Truck, b: Truck) =>
  ALONG.some((i) => ALONG.some((k) => Math.hypot(a.x + Math.sin(a.heading) * i - b.x - Math.sin(b.heading) * k, a.z + Math.cos(a.heading) * i - b.z - Math.cos(b.heading) * k) < 2.5))

async function watch(sites: Sites, each?: (world: Awaited<ReturnType<typeof yard>>['world'], second: number) => void) {
  const { world, stepWorld } = await yard(sites)
  const since = new Map<string, { state: string; at: number }>()
  const longest: Record<string, number> = {}
  const met = new Set<string>()
  const left = new Map<string, number>()
  world.onTruckGone = (id) => {
    const site = world.trucks.find((t) => t.id === id)!.siteId
    left.set(site, (left.get(site) ?? 0) + 1)
  }
  const note = (id: string, state: string, at: number) => {
    const known = since.get(id)
    if (known?.state !== state) since.set(id, { state, at })
    else longest[state] = Math.max(longest[state] ?? 0, at - known.at)
  }
  for (let i = 0; i < SECONDS * 10; i++) {
    stepWorld(0.1)
    each?.(world, i / 10)
    for (const f of world.forklifts) note(f.id, `forklift ${f.state}`, i / 10)
    for (const t of world.trucks) note(t.dockId, `truck ${t.phase}`, i / 10)
    if (i % 5) continue
    const out = world.trucks.filter((t) => t.phase !== 'scheduled')
    for (const [n, a] of out.entries()) for (const b of out.slice(n + 1)) if (a.siteId === b.siteId && touching(a, b)) met.add(`${a.siteId}: ${a.phase} and ${b.phase}`)
  }
  return { longest, met: [...met], left }
}

const three = (site: Sites[string]): Sites => ({ '*': { enabled: false }, A: site, B: site, C: site })

describe('a yard with much going on', () => {
  it.each<[string, Sites]>([
    ['the sites of the build', {}],
    ...BUILDINGS.map((building) => [`the most bays a ${building} takes`, three({ building, bays: building === 'sawtooth' ? 5 : 7, chargers: 6, sideBays: building === 'sawtooth' ? 4 : 0 })] satisfies [string, Sites]),
  ])('%s: nothing gets stuck, and no truck drives through another', async (_, sites) => {
    const { longest, met, left } = await watch(sites)
    expect(met).toEqual([])
    // A drive is over in a minute, a queue at a gate too.
    for (const [state, seconds] of Object.entries(longest)) if (!/charging|working|scheduled/.test(state)) expect(seconds, state).toBeLessThan(75)
    expect(Math.min(...left.values())).toBeGreaterThan(10)
  })

  it('serves every bay where one forklift has them all', async () => {
    const { longest } = await watch(three({ building: 'dc', bays: 3, chargers: 1 }))
    expect(longest['truck working']).toBeLessThan(SECONDS / 2)
  })

  it('lets trucks out while one is held at the gate, and the others stand behind it', async () => {
    let held: string | null = null
    let behind = 0
    let inside: string[] = []
    const { met } = await watch({ '*': { enabled: false }, A: { building: 'dc', bays: 6, chargers: 5 } }, (world, second) => {
      const gate = world.trucks.find((t) => t.phase === 'gate')
      if (!held && gate) {
        gate.held = true
        held = gate.id
      }
      if (second > SECONDS - 1) inside = world.trucks.filter((t) => t.phase !== 'enroute' && t.phase !== 'scheduled').map((t) => t.id)
      behind = Math.max(behind, world.trucks.filter((t) => t.phase === 'enroute' && t.speed === 0).length)
    })
    expect(held).not.toBeNull()
    expect(behind).toBeGreaterThan(1)
    expect(inside).toEqual([held])
    expect(met).toEqual([])
  })
})
