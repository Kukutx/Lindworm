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

/** A card's box with the attributes it is marked with, and a card whose height follows the tightening. */
function fakeBox(room: number, natural: number, tight: number) {
  const marks = new Set<string>()
  const box = {
    clientHeight: room,
    hasAttribute: (name: string) => marks.has(name),
    removeAttribute: (name: string) => void marks.delete(name),
    toggleAttribute: (name: string, on?: boolean) => {
      if (on ?? !marks.has(name)) marks.add(name)
      else marks.delete(name)
      return marks.has(name)
    },
  }
  const card = { get scrollHeight() { return marks.has('data-short') ? tight : natural } }
  return { box, card, marks }
}

describe('the desktop card on a short window', () => {
  it('is laid out tighter only where it would not show whole as it is', async () => {
    const { cardFit, LOOSEN_ROOM, LOW_CARD } = await import('./cardFit')
    // The site card (485 px) in the room the window leaves it, as measured in Chrome: cut short on a maximised
    // 1920 x 1080 at 125 % (1536 x 730, 450 px), 1920 x 950 (479) and 1280 x 800 (435); whole at 1366 x 768 (534).
    for (const room of [450, 479, 435, 355, 235]) expect(cardFit(room, 485).short, `${room}`).toBe(true)
    for (const room of [485, 534, 666]) expect(cardFit(room, 485).short, `${room}`).toBe(false)
    // The truck card (385 px) fits where the site card does not.
    expect(cardFit(450, 385).short).toBe(false)
    // Tightened, it stays so until it has room to spare: the panel under it changing tabs (379, 403 and 435 px at
    // 1280 x 800) or a row coming does not flip its spacing back and forth.
    expect(LOOSEN_ROOM).toBe(24)
    expect(cardFit(379, 385).short).toBe(true)
    expect(cardFit(403, 385, true).short).toBe(true)
    expect(cardFit(409, 385, true).short).toBe(false)
    expect(cardFit(403, 385, false).short).toBe(false)
    // Its head scrolls with its rows on the room alone, below a phone on its side's.
    expect(LOW_CARD).toBe(260)
    expect(cardFit(235, 200).low).toBe(true)
    expect(cardFit(235, 485).low).toBe(true)
    expect(cardFit(260, 485).low).toBe(false)
    expect(cardFit(355, 485).low).toBe(false)
  })

  it('decides on the card’s height without the tightening, so it never undoes itself', async () => {
    const { fitCard } = await import('./cardFit')
    // 485 px as it is, 444 tightened: at 460 px of room it is tightened, and stays so however often it is measured
    // (measured tightened, it would fit, lose the tightening and no longer fit).
    const { box, card, marks } = fakeBox(460, 485, 444)
    for (let i = 0; i < 3; i++) {
      fitCard(box, card)
      expect([...marks], `measure ${i}`).toEqual(['data-short'])
    }
    // With room for it as it is, and some to spare, the tightening comes off.
    box.clientHeight = 500
    fitCard(box, card)
    expect([...marks]).toEqual(['data-short'])
    box.clientHeight = 510
    fitCard(box, card)
    expect([...marks]).toEqual([])
    // A card just shown is decided anew: one that fits is not tightened because the one before it was.
    box.clientHeight = 460
    fitCard(box, card)
    expect([...marks]).toEqual(['data-short'])
    const small = { scrollHeight: 445 }
    fitCard(box, small, true)
    expect([...marks]).toEqual([])
    // Low: the head scrolls away too.
    box.clientHeight = 235
    fitCard(box, card)
    expect([...marks].sort()).toEqual(['data-low', 'data-short'])
  })

  it('is measured as each card is drawn, and again as its room or its rows change', async () => {
    type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
    const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
    const source = fs.readFileSync(new URL('./DetailPanel.tsx', import.meta.url), 'utf8')
    const at = source.indexOf('fitCard(box, card, true)')
    const effect = source.slice(source.lastIndexOf('useLayoutEffect(', at), source.indexOf('}, [key])', at))
    expect(effect).toContain('querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)')
    expect(effect).toMatch(/fitCard\(box, card, true\)\s+if \(typeof ResizeObserver/)
    expect(effect).toContain('new ResizeObserver(() => fitCard(box, card))')
    expect(effect).toContain('watch.observe(box)')
    expect(effect).toContain('watch.observe(rows)')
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
