import { beforeEach, describe, expect, it, vi } from 'vitest'

// The wording reads the world, so each test loads its own, in English unless it says otherwise.
async function fresh() {
  vi.resetModules()
  const { world, findCharger } = await import('./world')
  const { primeWorld } = await import('./simulation')
  const wording = await import('./wording')
  const i18n = await import('../../../i18n')
  i18n.setLang('en')
  primeWorld()
  return { world, findCharger, i18n, ...wording }
}

describe('what the interface says', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('names the charger a forklift stands at, and what a rest means', () => {
    const { world, findCharger, forkliftActivity } = ctx
    const f = world.forklifts[0]
    const charger = findCharger(f.chargerId)!.label
    Object.assign(f, { state: 'charging', resting: false, battery: 60 })
    expect(forkliftActivity(f)).toBe(`Charging at ${charger}`)
    Object.assign(f, { battery: 100 })
    expect(forkliftActivity(f)).toBe(`Idle at ${charger}`)
    Object.assign(f, { resting: true, battery: 60 })
    expect(forkliftActivity(f)).toBe(`Charging at ${charger} · no jobs until full`)
    // A charger is not a dock bay, and "stood down" is not plain words.
    expect(forkliftActivity(f)).not.toMatch(/bay|stood down/i)
  })

  it("names a bay in the reader's language, unless it was given a name of its own", async () => {
    const { i18n, bayName, eventText, alertText } = ctx
    const { searchWorld } = await import('./search')
    const { world } = ctx
    const params = { dock: 'Out 2', site: 'WH-04', truck: 'TRK-2104' }
    expect([bayName('Bay 2'), bayName('Dock A'), bayName('Bay 2 north')]).toEqual(['Bay 2', 'Dock A', 'Bay 2 north'])
    i18n.setLang('zh')
    expect([bayName('Bay 2'), bayName('In 3'), bayName('Out 1'), bayName('Dock A')]).toEqual(['车位 2', '入库 3', '出库 1', 'Dock A'])
    expect(eventText({ code: 'truck.docked', params } as never)).toContain('出库 2')
    expect(alertText({ code: 'dock.closed', params } as never)).toContain('出库 2')
    // By the name on screen and by the one on the door.
    for (const words of ['车位 2', 'bay 2']) expect(searchWorld(words, 7, 'dock').map((h) => h.code), words).toContain('车位 2')
    i18n.setLang('it')
    expect(ctx.truckSummary(world.trucks.find((t) => t.phase === 'working')!)).toContain('Baia')
  })

  it('words low stock so that a plural product name reads right', () => {
    const { eventText, alertText } = ctx
    const params = { product: 'gloves', site: 'WH-02', units: 212 }
    const said = [eventText({ code: 'stock.low', params } as never), alertText({ code: 'stock.low', params } as never)]
    for (const text of said) {
      expect(text).toBe('Nitrile Gloves stock is low at WH-02 · 212 units')
      expect(text).not.toMatch(/Gloves is/)
    }
  })

  it('says what every count counts and gives each unit one way of writing', () => {
    const { world, truckCargo, truckSummary, dockSummary, palletsMoved, speedText, weightText, distanceText } = ctx
    const tr = world.trucks.find((t) => t.phase === 'working' && t.done > 0 && t.done < t.total)!
    // The job and the load say which they are, so 2/6 and 2/7 do not stand side by side unexplained.
    expect(palletsMoved('outbound', 2, 6)).toBe('2/6 pallets loaded')
    expect(palletsMoved('inbound', 2, 6)).toBe('2/6 pallets unloaded')
    expect(truckCargo(tr)).toMatch(new RegExp(`^\\d+/${tr.capacity} pallet spaces · [\\d,]+ kg$`))
    // Where it is on the status line, how far its work has got on the meter: no count twice.
    expect(truckSummary(tr)).not.toMatch(/pallet/)
    const dock = world.docks.find((d) => d.truckId === tr.id)!
    expect(dockSummary(dock)).toBe(`${tr.id} · ${palletsMoved(tr.flow, tr.done, tr.total)}`)
    // Weights in kg whatever their size; speeds in whole km/h; distances spelled out beside times in minutes.
    expect(weightText(7200)).toBe('7,200 kg')
    expect(speedText(0)).toBe('0 km/h')
    expect(speedText(4.36)).toBe('4 km/h')
    expect(distanceText(48.4)).toBe('48 metres to go')
    expect(distanceText(1)).toBe('1 metre to go')
    expect(distanceText(-3)).toBe('0 metres to go')
  })

  it('words a count of one in the singular, in the cards, the feed and the alerts', () => {
    const { i18n, palletsMoved, palletCount, distanceText, eventText, alertText } = ctx
    // A fraction agrees with its whole.
    expect(palletsMoved('outbound', 0, 1)).toBe('0/1 pallet loaded')
    expect(palletsMoved('inbound', 1, 2)).toBe('1/2 pallets unloaded')
    expect(palletCount(1, 1)).toBe('1/1 pallet')
    expect(distanceText(1)).toBe('1 metre to go')
    const left = (done: number) => eventText({ code: 'truck.left', params: { truck: 'TRK-2104', dock: 'Bay 1', site: 'WH-02', done, flow: 'outbound' } } as never)
    expect(left(1)).toBe('TRK-2104 left Bay 1 · WH-02 — 1 pallet loaded')
    expect(left(2)).toBe('TRK-2104 left Bay 1 · WH-02 — 2 pallets loaded')
    expect(eventText({ code: 'truck.early', params: { truck: 'TRK-2104', done: 0, total: 1 } } as never)).toBe('TRK-2104 cleared to leave early · 0/1 pallet moved')
    const low = { code: 'stock.low', params: { product: 'gloves', site: 'WH-02', units: 1 } } as never
    expect([eventText(low), alertText(low)]).toEqual(['Nitrile Gloves stock is low at WH-02 · 1 unit', 'Nitrile Gloves stock is low at WH-02 · 1 unit'])
    // Chinese has the one form.
    i18n.setLang('zh')
    expect(palletsMoved('inbound', 1, 1)).toBe('已卸车 1/1 托盘')
    expect(distanceText(1)).toBe('还有 1 米')
  })

  it("writes every figure in the reader's language", () => {
    const { i18n, weightText, energyText, palletCount, distanceText, siteLine } = ctx
    expect(energyText(32.68)).toBe('32.7 kWh')
    expect(palletCount(2, 6)).toBe('2/6 pallets')
    expect(distanceText(1234.4)).toBe('1,234 metres to go')
    // A deployment's German: "7,200 kg" would read as seven point two kilograms there.
    i18n.registerLanguage('de', { label: 'DE', locale: 'de-DE', messages: { '{pct}% full · {n} docked': '{pct} % voll · {n} angedockt' } })
    i18n.setLang('de')
    expect(weightText(7200)).toBe('7.200 kg')
    expect(distanceText(1234.4)).toBe('1.234 metres to go')
    expect(energyText(32.68)).toBe('32,7 kWh')
    expect(siteLine(78, 1)).toBe('78 % voll · 1 angedockt')
  })

  it('gives the same lines in Chinese, with the counts in them', () => {
    const { i18n, trucksLine, siteLine, palletsMoved } = ctx
    i18n.setLang('zh')
    expect(trucksLine(2, 1)).toBe('靠泊 2 · 在途 1')
    expect(siteLine(78, 1)).toBe('库容 78% · 靠泊 1')
    expect(palletsMoved('inbound', 3, 6)).toBe('已卸车 3/6 托盘')
    i18n.setLang('en')
    expect(trucksLine(2, 1)).toBe('2 docked · 1 inbound')
    expect(siteLine(78, 1)).toBe('78% full · 1 docked')
  })
})
