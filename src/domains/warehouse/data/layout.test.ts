import { describe, expect, it, vi } from 'vitest'
import { resolveConfig, type WareTrackConfig } from '../../../app/config'
import { buildLeg } from '../sim/path'
import { BUILDINGS, layOut } from './layout'

async function deployed(sites: NonNullable<WareTrackConfig['sites']>) {
  vi.resetModules()
  const { setUpSites } = await import('../setUp')
  const problems = setUpSites(resolveConfig({ sites }, {}, ''))
  return { problems, ...(await import('./sites')), ...(await import('../sim/world')), ...(await import('../sim/simulation')) }
}

describe('a layout worked out from a few numbers', () => {
  const cases = BUILDINGS.flatMap((building) => [1, 2, 4, 7].flatMap((bays) => [1, 3, 6].flatMap((chargers) => [undefined, 20, 50].map((width) => ({ building, bays, chargers, width })))))

  it.each(cases)('$building, $bays bays, $chargers chargers, $width m: fits its block, clear of itself', ({ building, bays, chargers, width }) => {
    const L = layOut(building, { bays, chargers, width, sideBays: building === 'sawtooth' ? 3 : 0 }, ['cardboard', 'led'])
    const front = L.bays.filter((b) => b.sideZ === undefined)
    expect(front.length).toBeGreaterThan(0)
    expect(front.length).toBeLessThanOrEqual(bays)
    expect(L.x0).toBeGreaterThanOrEqual(-39)
    expect(L.x1).toBeLessThanOrEqual(31)
    expect(L.zf - L.depth).toBeGreaterThanOrEqual(-33)
    // Doors are in the wall, a truck's width and more apart.
    for (const x of L.doors) expect(x - L.x0 > 1.6 && L.x1 - x > 1.6).toBe(true)
    for (let i = 1; i < L.doors.length; i++) expect(L.doors[i] - L.doors[i - 1]).toBeGreaterThanOrEqual(4.3)
    // Every charger is on the block, and no truck stands where a pallet or a charger is.
    for (const [x, z] of L.chargers) expect(x > -39 && x < 39 && z < 8).toBe(true)
    for (const { p } of L.slots) for (const b of front) expect(Math.abs(p[0] - b.x)).toBeGreaterThan(2.5)
    if (L.platform) for (const [x] of L.chargers) for (const d of L.doors) expect(Math.abs(x - d)).toBeGreaterThan(1.8)
    // Trucks turn off the lane between the gate and the way out.
    for (const b of front) expect(b.x - 9.5 > L.exitX && b.x < L.gateX - 9).toBe(true)
    expect(buildLeg([[L.gateX, L.zLane], [L.bays[0].x, L.zLane]], 1).length).toBeGreaterThan(0)
  })
})

describe('a deployment that lays its own sites out', () => {
  const own = {
    '*': { enabled: false },
    'MXP-1': { name: 'Malpensa', building: 'dc', bays: 5, chargers: 4, capacity: 6000, stock: 4100, block: [0, 0] },
    'MXP-2': { name: 'Fresh', building: 'cold', bays: ['North', 'South'] },
  }

  it('has those and no others, and runs', async () => {
    const { problems, SITE_ORDER, SITES, SITE_BLOCKS, world, stepWorld } = await deployed(own)
    expect(problems).toEqual([])
    expect(SITE_ORDER).toEqual(['MXP-1', 'MXP-2'])
    expect(SITE_BLOCKS.size).toBe(2)
    expect(SITES['MXP-1']).toMatchObject({ name: 'Malpensa', capacity: 6000, stock: 4100, origin: [0, 0] })
    expect(world.docks.map((d) => d.id)).toEqual(['MXP-1:Bay 1', 'MXP-1:Bay 2', 'MXP-1:Bay 3', 'MXP-1:Bay 4', 'MXP-1:Bay 5', 'MXP-2:North', 'MXP-2:South'])
    expect(world.trucks.some((t) => t.phase === 'working')).toBe(true)
    const gone = new Set<string>()
    world.onTruckGone = (id) => gone.add(id)
    for (let i = 0; i < 9000; i++) stepWorld(0.1)
    expect(gone.size).toBeGreaterThan(3)
    expect(world.forklifts.every((f) => Number.isFinite(f.x) && Number.isFinite(f.battery))).toBe(true)
  })

  it('can stand beside the sites of the build, or take the id of one', async () => {
    const { SITE_ORDER, SITES, LAYOUTS } = await deployed({ 'WH-01': { building: 'highbay', bays: 2 }, 'WH-06': { building: 'sawtooth', sideBays: 2 } })
    expect(SITE_ORDER).toEqual(['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05', 'WH-06'])
    expect(SITES['WH-01'].style).toBe('highbay')
    expect(LAYOUTS['WH-06'].bays.filter((b) => b.sideZ !== undefined)).toHaveLength(2)
    expect(new Set(SITE_ORDER.map((id) => SITES[id].origin.join())).size).toBe(6)
  })

  it('says what it could not use, and uses the rest', async () => {
    const { problems, SITE_ORDER } = await deployed({
      '*': { enabled: false },
      'no good': { building: 'dc' },
      castle: { building: 'castle' },
      A: { building: 'dc', block: [9, 9], inventory: [{ product: 'unobtainium', units: 3 }], bays: 30 },
    })
    expect(SITE_ORDER).toEqual(['A'])
    expect(problems.join('\n')).toMatch(/no good[\s\S]*castle[\s\S]*block is[\s\S]*known product[\s\S]*bays fit/)
  })

  it('leaves the build as it was when nothing is asked', async () => {
    const { SITE_ORDER, problems } = await deployed({})
    expect(SITE_ORDER).toHaveLength(5)
    expect(problems).toEqual([])
  })
})
