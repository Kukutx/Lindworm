import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

describe('the shipment tracker', () => {
  it('names what its loading step counts', async () => {
    vi.resetModules()
    const { world } = await import('../../sim/world')
    const { primeWorld } = await import('../../sim/simulation')
    const { useStore } = await import('../../store/useStore')
    const { ShipmentTracker } = await import('./ShipmentTracker')
    primeWorld()
    const tr = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    Object.assign(useStore.getInitialState(), { selection: { kind: 'truck', id: tr.id } })
    const html = renderToStaticMarkup(createElement(ShipmentTracker))
    expect(html).toContain(`${tr.flow === 'outbound' ? 'Loading' : 'Unloading'} ${tr.done}/${tr.total} pallets`)
  })
})
