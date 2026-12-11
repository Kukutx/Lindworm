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

/**
 * A card's head as the desktop card draws it where its room is low (`data-low`): its own classes, the text, the
 * buttons' names left once what it hides there is gone, whether its picture is left, and its name (the line in 15 px).
 */
function lowHead(html: string) {
  const from = html.indexOf('<div data-card-head')
  const hidden = 'group-data-[low]/card:hidden'
  const open: boolean[] = []
  let text = ''
  let title = ''
  let inTitle = -1
  const buttons: string[] = []
  // Its first part is its picture (a thumbnail, or the network's badge).
  let picture: boolean | undefined
  for (const [, close, tag, attrs, words] of html.slice(from).matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    if (words !== undefined) {
      if (!open.includes(true)) text += words
      if (inTitle >= 0) title += words
      continue
    }
    if (close) {
      if (open.length - 1 === inTitle) inTitle = -1
      open.pop()
      if (!open.length) break
      continue
    }
    if (attrs.endsWith('/')) continue
    const classes = /class="([^"]*)"/.exec(attrs)?.[1].split(' ') ?? []
    if (tag === 'button' && !open.includes(true) && !classes.includes(hidden)) buttons.push(/aria-label="([^"]*)"/.exec(attrs)?.[1] ?? '')
    if (classes.includes('text-[15px]')) inTitle = open.length
    if (open.length === 1 && picture === undefined) picture = !classes.includes(hidden)
    open.push(classes.includes(hidden))
  }
  return { classes: /^<div data-card-head="true" class="([^"]*)"/.exec(html.slice(from))![1].split(' '), text: text.trim(), title: title.trim(), buttons, picture }
}

/**
 * A card's box with the attributes it is marked with, in a layout `room` + 95 px tall (79 px down, 16 px clear of the
 * foot); and a card, its rows first, whose height follows the tightening.
 */
function fakeBox(room: number, natural: number, tight: number) {
  const marks = new Set<string>()
  const layout = { clientHeight: room + 95, panel: null as { offsetTop: number; offsetHeight: number } | null, asked: [] as string[] }
  const box = {
    clientHeight: room,
    offsetTop: 79,
    get offsetHeight() {
      return this.clientHeight
    },
    parentElement: Object.assign(layout, { querySelector: (selector: string) => (layout.asked.push(selector), layout.panel) }),
    hasAttribute: (name: string) => marks.has(name),
    removeAttribute: (name: string) => void marks.delete(name),
    toggleAttribute: (name: string, on?: boolean) => {
      if (on ?? !marks.has(name)) marks.add(name)
      else marks.delete(name)
      return marks.has(name)
    },
  }
  const rows = { name: 'rows' }
  const card = { firstElementChild: rows, lastElementChild: { name: 'end' }, get scrollHeight() { return marks.has('data-short') ? tight : natural } }
  return { box, card, rows, marks, layout }
}

/**
 * The window `height` px tall at 1280 px wide, as Chrome draws it: the operations panel 157 px up and `ops` px tall,
 * the card's box from 79 px down to 12 px above it.
 */
function overOps(fake: ReturnType<typeof fakeBox>, height: number, ops: number) {
  fake.layout.clientHeight = height
  fake.layout.panel = { offsetTop: height - 157 - ops, offsetHeight: ops }
  fake.box.clientHeight = height - 79 - (157 + ops + 12)
  return { panel: fake.layout.panel, tallest: 202 }
}

describe('the desktop card on a short window', () => {
  it('is laid out tighter only where it would not show whole as it is', async () => {
    const { cardFit, LOOSEN_ROOM, LOW_CARD } = await import('./cardFit')
    // The site card (485 px) against the room it is fitted to (steadyRoom, with the panel under it at its tallest):
    // cut short in less than its height, whole in as much or more. At 1366 x 768 that room is 449 px, so the site
    // card is tightened there on every tab.
    for (const room of [450, 479, 435, 355, 235]) expect(cardFit(room, 485).short, `${room}`).toBe(true)
    for (const room of [485, 534, 666]) expect(cardFit(room, 485).short, `${room}`).toBe(false)
    // The truck card (385 px) fits where the site card does not.
    expect(cardFit(450, 385).short).toBe(false)
    // Tightened, it stays so until it has room to spare: a window a few px taller or a row of its own coming and
    // going does not flip its spacing back and forth.
    expect(LOOSEN_ROOM).toBe(24)
    expect(cardFit(379, 385).short).toBe(true)
    expect(cardFit(403, 385, true).short).toBe(true)
    expect(cardFit(409, 385, true).short).toBe(false)
    expect(cardFit(403, 385, false).short).toBe(false)
    // Its head takes one line on that room alone, below a phone on its side's.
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
    // Low: the head takes one line too.
    box.clientHeight = 235
    fitCard(box, card)
    expect([...marks].sort()).toEqual(['data-low', 'data-short'])
  })

  it('is fitted to the room it has with the panel under it at its tallest, so the panel’s tabs and rows do not change it', async () => {
    const { fitCard, steadyRoom } = await import('./cardFit')
    // At 1280 x 800 the panel's tabs and their rows leave the card 435, 403 and 379 px (117, 149 and 173 px tall, as
    // measured in Chrome); at its tallest (202 px) 350. The truck card (385 px) is tightened on every tab, one that
    // fits in 350 on none, whichever tab it is shown on first.
    for (const natural of [385, 340]) {
      for (const first of [117, 149, 173]) {
        const fake = fakeBox(0, natural, natural - 40)
        const seen = new Set<string>()
        for (const [k, ops] of [first, 117, 149, 173, 202, 117].entries()) {
          const under = overOps(fake, 800, ops)
          expect(fake.box.clientHeight + ops).toBe(552)
          expect(steadyRoom(fake.box, under)).toBe(350)
          fitCard(fake.box, fake.card, k === 0, under)
          seen.add([...fake.marks].join())
        }
        expect([...seen], `${natural} px, first on ${first}`).toEqual([natural > 350 ? 'data-short' : ''])
      }
    }
    // Where the tracker reaches further under the card than the panel does (a wide window, the panel 26 px up), the
    // panel counts only as far as it can reach past it.
    const wide = fakeBox(800 - 79 - 159, 485, 444)
    wide.layout.clientHeight = 800
    const low = { panel: { offsetTop: 800 - 26 - 117, offsetHeight: 117 }, tallest: 202 }
    expect(steadyRoom(wide.box, low)).toBe(800 - 79 - (26 + 202 + 12))
    expect(steadyRoom(wide.box, { ...low, tallest: 100 })).toBe(800 - 79 - 159)
    // Without the panel, the room the box has.
    expect(steadyRoom(wide.box)).toBe(800 - 79 - 159)
  })

  it('is fitted as each card is drawn, and again as its box or its rows change size, until it goes', async () => {
    const { watchCard } = await import('./cardFit')
    const observed: unknown[] = []
    const fire: (() => void)[] = []
    let stopped = 0
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          fire.push(changed)
        }
        observe(target: unknown) {
          observed.push(target)
        }
        disconnect() {
          stopped++
        }
      },
    )
    try {
      // The truck card at 1280 x 800 on the tab that leaves it the most room (435 px): fitted at once to the panel's
      // tallest, found beside the box.
      const fake = fakeBox(0, 385, 345)
      overOps(fake, 800, 117)
      type Watched = Parameters<typeof watchCard>
      const stop = watchCard(fake.box as unknown as Watched[0], fake.card as unknown as Watched[1])
      expect(fake.layout.asked).toEqual([':scope > [data-panel="ops"]'])
      expect([...fake.marks]).toEqual(['data-short'])
      // Watched: the box (its room) and the card's rows, not what follows them.
      expect(observed).toEqual([fake.box, fake.rows])
      // As the box changes size with the panel still under it (its shortest tab, 435 px), it stays fitted to the
      // panel at its tallest.
      fire[0]()
      expect([...fake.marks]).toEqual(['data-short'])
      // Its room grown (the panel gone): a little past it, it stays tightened; with room to spare, it is laid out as it is.
      fake.layout.panel = null
      fake.box.clientHeight = 400
      fire[0]()
      expect([...fake.marks]).toEqual(['data-short'])
      fake.box.clientHeight = 435
      fire[0]()
      expect([...fake.marks]).toEqual([])
      stop?.()
      expect(stopped).toBe(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is watched for the card shown, beside the operations panel it is fitted to', async () => {
    type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
    const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
    const source = fs.readFileSync(new URL('./DetailPanel.tsx', import.meta.url), 'utf8')
    const at = source.indexOf('if (box && card) return watchCard(box, card)\n  }, [key])')
    expect(at).toBeGreaterThan(0)
    expect(source.slice(source.lastIndexOf('useLayoutEffect(', at), at)).toContain('const card = box?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)')
    // The card's box is what the cards' parts ask about (`group/card`), in the layout beside the operations panel.
    vi.resetModules()
    const { primeWorld } = await import('../../sim/simulation')
    primeWorld()
    const { DetailPanel } = await import('./DetailPanel')
    const { OpsPanel } = await import('./OpsPanel')
    expect(renderToStaticMarkup(createElement(DetailPanel))).toMatch(/^<div class="group\/card absolute /)
    expect(renderToStaticMarkup(createElement(OpsPanel))).toMatch(/^<div data-panel="ops" [^>]*class="card /)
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
      // Where the room is shortest its head stays pinned, cut to one line: the card's name and its buttons.
      const head = lowHead(html)
      expect(head.classes, name).toContain('sticky')
      expect(head.classes.filter((c) => c.startsWith('group-data-[low]/card:') && c !== 'group-data-[low]/card:items-center'), name).toEqual([])
      expect(head.text, name).toBe(head.title)
      expect(head.picture, name).toBe(false)
      expect(head.title, name).not.toBe('')
      // The site in view and the network are what the card shows with nothing chosen: nothing to close.
      if (name !== 'network') expect(head.buttons, name).toEqual(expect.arrayContaining(name === 'site' ? ['Centre on this'] : ['Centre on this', 'Close']))
    }
    // The site card's tiles, its headings and its way in.
    const site = classLists(cards.site).filter((l) => l.some((c) => c.startsWith(short))).length
    expect(site).toBeGreaterThanOrEqual(12)
    // Rows keep their height: they are read and pointed at.
    expect(cards.site).not.toMatch(/group-data-\[short\]\/card:h-/)
  })
})
