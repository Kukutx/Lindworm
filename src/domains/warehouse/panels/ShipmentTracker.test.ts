import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

describe('the shipment tracker', () => {
  it('names what its loading step counts', async () => {
    vi.resetModules()
    await import('../../../testing/warehouse')
    const { world } = await import('../sim/world')
    const { primeWorld } = await import('../sim/simulation')
    const { useStore } = await import('../../../store/useStore')
    const { ShipmentTracker } = await import('./ShipmentTracker')
    primeWorld()
    const tr = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    Object.assign(useStore.getInitialState(), { selection: { kind: 'truck', id: tr.id } })
    const html = renderToStaticMarkup(createElement(ShipmentTracker))
    expect(html).toContain(`${tr.flow === 'outbound' ? 'Loading' : 'Unloading'} ${tr.done}/${tr.total} pallets`)
  })
})
