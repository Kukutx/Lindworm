import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// Each test draws the cards over a world of its own, in English.
async function fresh() {
  vi.resetModules()
  await import('../../../testing/warehouse')
  const { world } = await import('../sim/world')
  const { primeWorld } = await import('../sim/simulation')
  const history = await import('../sim/history')
  const { setLang } = await import('../../../i18n')
  const { useStore } = await import('../../../store/useStore')
  const details = await import('./details')
  setLang('en')
  primeWorld()
  history.seedHistory()
  const draw = <P extends object>(component: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(component, props))
  const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  return { world, history, useStore, draw, text, ...details }
}

describe('the detail cards', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('on a window under 500 px tall, tightens the head, the status line and the action row, so the meter shows whole', () => {
    // At 844 x 390 the truck's "3/6 pallets unloaded" lay half under the action row: 16 px more room above it.
    const { world, draw, TruckDetail } = ctx
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done > 0 && t.done < t.total)!
    const html = draw(TruckDetail, { truck })
    const short = '[@media(max-height:499.98px)]:'
    expect(html).toMatch(/data-card-head[^>]*class="[^"]*\[@media\(max-height:499\.98px\)\]:pb-\[8px\]/)
    expect(html).toContain(`pt-[11px] pb-[9px] ${short}pt-[8px] ${short}pb-[6px]`)
    expect(html).toContain(`card-foot flex items-center gap-[9px] pt-[9px] ${short}pt-[6px]`)
  })

  it("says what a forklift's rest will do before it is pressed, not only after", () => {
    const { world, draw, text, ForkliftDetail } = ctx
    const f = world.forklifts[0]
    const card = () => text(draw(ForkliftDetail, { forklift: f }))
    for (const state of ['toWork', 'charging', 'toCharger'] as const) {
      Object.assign(f, { state, resting: false, battery: 60 })
      expect(card()).toContain('No new jobs until fully charged')
    }
    Object.assign(f, { state: 'charging', resting: true, battery: 60 })
    expect(card()).toContain('Returns to duty by itself at 100%')
    expect(card()).not.toContain('No new jobs until fully charged')
  })

  it('follows with the location arrow of a map, not the arrow of a link that opens elsewhere', () => {
    const { world, draw, ForkliftDetail, TruckDetail } = ctx
    for (const html of [draw(ForkliftDetail, { forklift: world.forklifts[0] }), draw(TruckDetail, { truck: world.trucks.find((t) => t.phase === 'working')! })]) {
      const follow = /<button[^>]*aria-label="Follow"[^>]*>([\s\S]*?)<\/button>/.exec(html)![1]
      expect(follow).toContain('lucide-navigation')
      expect(follow).not.toContain('arrow-up-right')
    }
  })

  it('keeps a card head, with its name and buttons, at the top while the card scrolls', () => {
    const { world, draw, TruckDetail, NetworkDetail } = ctx
    const truck = draw(TruckDetail, { truck: world.trucks.find((t) => t.phase === 'working')! })
    // The head comes first, marked as such: the shadow at the foot measures the room for rows under it.
    const head = (html: string) => /^<div data-card-head="true" class="([^"]*)">/.exec(html)![1].split(' ')
    for (const html of [truck, renderToStaticMarkup(createElement(NetworkDetail))]) {
      expect(head(html)).toEqual(expect.arrayContaining(['sticky', 'top-0', 'bg-(--pop)']))
    }
    // The close button is in the head, before the status line that follows it.
    expect(truck.indexOf('aria-label="Close"')).toBeGreaterThan(0)
    expect(truck.indexOf('aria-label="Close"')).toBeLessThan(truck.indexOf('pt-[11px] pb-[9px]'))
  })

  it('lets a line under a name take two lines, breaking between its parts and never inside one', () => {
    const { world, draw, TruckDetail } = ctx
    const tr = world.trucks.find((t) => t.phase === 'working')!
    const html = draw(TruckDetail, { truck: tr })
    // Driver and plate are each kept whole ("KTR-4410" does not break at its hyphen), the dot stays with the first.
    const part = (text: string) => `<span class="inline-block max-w-full truncate align-bottom">${text}</span>`
    expect(html).toContain(`${part(`${tr.driver} ·`)} ${part(tr.plate)}`)
    expect(html).toMatch(/class="tnum mt-\[4px\] line-clamp-2 /)
    // The status line beside the chip does the same.
    expect(html).toContain(`${part(`${tr.siteId} ·`)} ${part(tr.dockId.split(':')[1])}`)
  })

  it('counts the bays in use as the trucks docked at them, the number every other line gives', async () => {
    const { world, draw, text, SiteDetail } = ctx
    const { siteStats } = await import('../sim/view')
    const id = world.docks[0].siteId
    const s = siteStats(id)
    // A truck booked onto a bay but still on the road does not make the bay in use.
    expect(s.busy).toBeGreaterThan(s.docked)
    const card = text(draw(SiteDetail, { id }))
    expect(card).toContain(`Truck bays ${s.docked} / ${s.docks.length} in use`)
    expect(card).toContain(`${s.docked} docked · ${s.onTheWay} inbound · `)
    expect(card).toMatch(/\d+ pallets? staged/)
  })

  it('says how many pallets an early departure would leave behind, one or more', () => {
    const { world, draw, text, TruckDetail } = ctx
    const tr = world.trucks.find((t) => t.phase === 'working' && t.total >= 3)!
    Object.assign(tr, { done: tr.total - 1 })
    expect(text(draw(TruckDetail, { truck: tr }))).toContain('Depart now 1 pallet would stay behind')
    Object.assign(tr, { done: tr.total - 2 })
    expect(text(draw(TruckDetail, { truck: tr }))).toContain('Depart now 2 pallets would stay behind')
  })

  it("words a site's figures for the day by their number, one or more", () => {
    // Early in the day a live backend sends one of each: "Outbound today 1 trucks" read wrong.
    const { world, draw, text, SiteDetail } = ctx
    const id = world.docks[0].siteId
    Object.assign(world.sites[id], { outboundToday: 1, putAwaysToday: 1 })
    expect(text(draw(SiteDetail, { id }))).toContain('Outbound today 1 truck Put-aways today 1 pallet ')
    Object.assign(world.sites[id], { outboundToday: 2, putAwaysToday: 0 })
    expect(text(draw(SiteDetail, { id }))).toContain('Outbound today 2 trucks Put-aways today 0 pallets ')
  })

  it("shows a truck's work and load as what they are, in kg and whole km/h", () => {
    const { world, draw, text, TruckDetail, ForkliftDetail } = ctx
    const tr = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    const card = text(draw(TruckDetail, { truck: tr }))
    expect(card).toContain(`${tr.done}/${tr.total} pallets ${tr.flow === 'outbound' ? 'loaded' : 'unloaded'}`)
    expect(card).toMatch(new RegExp(`Cargo \\d+/${tr.capacity} pallet spaces · [\\d,]+ kg`))
    expect(card).toMatch(/Speed \d+ km\/h/)
    const f = world.forklifts[0]
    Object.assign(f, { speed: 0 })
    expect(text(draw(ForkliftDetail, { forklift: f }))).toContain('Speed 0 km/h')
  })
})
