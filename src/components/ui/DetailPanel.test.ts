import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// The cards over a world of their own, in English.
async function fresh() {
  vi.resetModules()
  const { world } = await import('../../sim/world')
  const { primeWorld } = await import('../../sim/simulation')
  const { setLang } = await import('../../i18n')
  const details = await import('../warehouse/details')
  setLang('en')
  primeWorld()
  const draw = <P extends object>(component: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(component, props))
  return { world, draw, ...details }
}

/** The classes of every element in `html`. */
const classLists = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1].split(' '))

describe('the desktop card on a short window', () => {
  it('is laid out tighter where its room is short, and its head scrolls with its rows where that room is a phone sheet’s', async () => {
    const { SHORT_CARD, LOW_CARD } = await import('./DetailPanel')
    // The room the card's box has (its height, as measured in Chrome on 0.1.7) for the site, network, truck, forklift,
    // bay and pallet cards at each size: the operations panel and the tracker under it leave it more or less.
    const rooms = { '1440x900': [485, 534], '1366x768': [470, 534], '1280x800': [371, 435], '1280x720': [291, 355], '1280x600': [171, 235] }
    // Tighter from 1280 x 800 down, where the site card's inventory ran under its action row; not at 1366 x 768, where
    // every card shows whole as it is.
    for (const size of ['1280x800', '1280x720', '1280x600'] as const) expect(rooms[size][1], size).toBeLessThan(SHORT_CARD)
    for (const size of ['1440x900', '1366x768'] as const) expect(rooms[size][0], size).toBeGreaterThanOrEqual(SHORT_CARD)
    // The head pinned leaves 50 to 110 px of rows at 1280 x 600, as little as a phone on its side; at 1280 x 720 it stays.
    expect(rooms['1280x600'][1]).toBeLessThan(LOW_CARD)
    expect(rooms['1280x720'][0]).toBeGreaterThanOrEqual(LOW_CARD)

    // The card's box is what the cards' parts ask about (`group/card`).
    vi.resetModules()
    const { primeWorld } = await import('../../sim/simulation')
    primeWorld()
    const { DetailPanel } = await import('./DetailPanel')
    expect(renderToStaticMarkup(createElement(DetailPanel))).toMatch(/^<div class="group\/card absolute /)
  })

  it('takes room out of the spacing of every card’s parts, never adds any, and leaves the rows as they are', async () => {
    const { world, draw, SiteDetail, NetworkDetail, TruckDetail, ForkliftDetail, PalletDetail, DockDetail, ChargerDetail, ContainerDetail } = await fresh()
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done > 0 && t.done < t.total)!
    const cards = {
      site: draw(SiteDetail, { id: world.docks[0].siteId }),
      network: draw(NetworkDetail, {}),
      truck: draw(TruckDetail, { truck }),
      forklift: draw(ForkliftDetail, { forklift: world.forklifts[0] }),
      pallet: draw(PalletDetail, { pallet: world.pallets[0] }),
      bay: draw(DockDetail, { dock: world.docks[0] }),
      charger: draw(ChargerDetail, { charger: world.chargers[0] }),
      container: draw(ContainerDetail, { container: world.containers[0] }),
    }
    const short = 'group-data-[short]/card:'
    const px = (cls: string) => Number(/-\[(\d+(?:\.\d+)?)px\]$/.exec(cls)?.[1])
    for (const [name, html] of Object.entries(cards)) {
      let tighter = 0
      for (const list of classLists(html)) {
        for (const cls of list.filter((c) => c.startsWith(short))) {
          // A spacing or a line height in px, against the same one the part has on a tall card.
          const prop = cls.slice(short.length).replace(/-\[[^\]]+\]$/, '')
          expect(['pt', 'pb', 'mt', 'leading'], `${name}: ${cls}`).toContain(prop)
          const base = list.find((c) => c.startsWith(`${prop}-[`))
          // A line height the part takes from the page (1.5 of its size) where it sets none.
          const size = px(list.find((c) => c.startsWith('text-[')) ?? 'text-[11.5px]')
          const was = base ? px(base) : size * 1.5
          expect(px(cls), `${name}: ${cls} against ${base ?? `${was} px`}`).toBeLessThan(was)
          tighter++
        }
      }
      // The head, the status line and, where a card has one, the action row; the site card's tiles and headings too.
      expect(tighter, name).toBeGreaterThanOrEqual(3)
      // Its head is not pinned where the room is shortest.
      expect(html, name).toMatch(/data-card-head="true" class="[^"]*\bsticky\b[^"]*group-data-\[low\]\/card:static group-data-\[low\]\/card:before:hidden/)
    }
    // The site card's tiles, its headings and its way in.
    const site = classLists(cards.site).filter((l) => l.some((c) => c.startsWith(short))).length
    expect(site).toBeGreaterThanOrEqual(12)
    // Rows keep their height: they are read and pointed at.
    expect(cards.site).not.toMatch(/group-data-\[short\]\/card:h-/)
  })
})
