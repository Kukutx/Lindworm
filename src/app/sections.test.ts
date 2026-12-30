import { beforeEach, describe, expect, it, vi } from 'vitest'

async function fresh() {
  vi.resetModules()
  await import('../testing/warehouse')
  const { world } = await import('../domains/warehouse/sim/world')
  const { primeWorld } = await import('../domains/warehouse/sim/simulation')
  primeWorld()
  return { truck: world.trucks[0].id, ...(await import('./sections')) }
}

describe('sections a deployment adds to the cards', () => {
  let warnings: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
    return () => vi.restoreAllMocks()
  })

  it('are on the cards of their kinds, in the order added; one under a name in use takes its place', async () => {
    const { addSection, sectionsOf } = await fresh()
    const rows = () => []
    addSection({ id: 'orders', kinds: ['truck', 'site'], rows })
    addSection({ id: 'everywhere', draw: () => {} })
    addSection({ id: 'orders', kinds: ['truck'], title: 'Orders', rows })
    expect(sectionsOf('truck').map((s) => [s.id, s.title])).toEqual([['orders', 'Orders'], ['everywhere', undefined]])
    expect(sectionsOf('site').map((s) => s.id)).toEqual(['everywhere'])
    expect(warnings).not.toHaveBeenCalled()
  })

  it('are left out, and said to be, with no name, nothing to show or a kind there is not', async () => {
    const { addSection, sectionsOf } = await fresh()
    const rows = () => []
    for (const wrong of [undefined, { rows }, { id: 'a' }, { id: 'b', rows: 'x' }, { id: 'c', kinds: ['lorry'], rows }, { id: 'd', kinds: 'truck', rows }]) addSection(wrong as never)
    expect(sectionsOf('truck')).toEqual([])
    expect(warnings).toHaveBeenCalledTimes(6)
    expect(String(warnings.mock.calls[4][0])).toMatch(/"c" was left out: there is no kind "lorry"; there are .*truck.*site/)
  })

  it('show the lines that are lines, and lead only to what is there', async () => {
    const { readRows, truck } = await fresh()
    expect(readRows([{ label: 'Open orders', value: 2 }, null, { label: 'x' }, { value: 'y' }, { label: 'z', value: {} }, { label: 'At', value: 'here', to: { kind: 'truck', id: truck } }, { label: 'At', value: 'gone', to: { kind: 'truck', id: 'nobody' } }])).toEqual([
      { label: 'Open orders', value: '2' },
      { label: 'At', value: 'here', to: { kind: 'truck', id: truck } },
      { label: 'At', value: 'gone' },
    ])
    for (const nothing of [undefined, null, 'text', {}]) expect(readRows(nothing)).toEqual([])
  })

  it('are asked no more than once a second, and every five where they do not say', async () => {
    const { everyMs } = await fresh()
    expect([undefined, 0, -1, NaN, 0.1, 30].map((every) => everyMs({ id: 'a', every }))).toEqual([5000, 5000, 5000, 5000, 1000, 30_000])
  })

  it('say once what went wrong', async () => {
    const { sectionFailed } = await fresh()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    sectionFailed({ id: 'a' }, new Error('x'))
    sectionFailed({ id: 'a' }, new Error('x'))
    expect(errors).toHaveBeenCalledTimes(1)
  })
})
