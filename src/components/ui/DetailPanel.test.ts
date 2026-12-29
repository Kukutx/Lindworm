import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// The cards over a world of their own, in English.
async function fresh() {
  vi.resetModules()
  await import('../../testing/warehouse')
  const { world } = await import('../../domains/warehouse/sim/world')
  const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
  const { setLang } = await import('../../i18n')
  const details = await import('../../domains/warehouse/panels/details')
  setLang('en')
  primeWorld()
  const draw = <P extends object>(component: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(component, props))
  return { world, draw, ...details }
}

/** The classes of every element in `html`. */
const classLists = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1].split(' '))

/**
 * A card's head as the desktop card draws it tucked (`data-tucked`): its own classes; the text left to see, left to
 * read and gone once what it hides there is gone; the buttons' names; whether its picture is left; and its name (the
 * line in 15 px).
 */
function tuckedHead(html: string) {
  const from = html.indexOf('<div data-card-head')
  const off = 'group-data-[tucked]/card:hidden'
  const unseen = 'group-data-[tucked]/card:sr-only'
  // Each open element: whether it is gone, and whether it is out of sight.
  const open: { gone: boolean; unseen: boolean }[] = []
  let seen = ''
  let read = ''
  let gone = ''
  let title = ''
  let inTitle = -1
  const buttons: string[] = []
  // Its first part is its picture (a thumbnail, or the network's badge).
  let picture: boolean | undefined
  for (const [, close, tag, attrs, words] of html.slice(from).matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    if (words !== undefined) {
      if (!open.some((e) => e.gone)) read += words
      else gone += words
      if (!open.some((e) => e.gone || e.unseen)) seen += words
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
    const element = { gone: classes.includes(off), unseen: classes.includes(unseen) }
    if (tag === 'button' && !open.some((e) => e.gone || e.unseen) && !element.gone && !element.unseen) buttons.push(/aria-label="([^"]*)"/.exec(attrs)?.[1] ?? '')
    if (classes.includes('text-[15px]')) inTitle = open.length
    if (open.length === 1 && picture === undefined) picture = !element.gone
    open.push(element)
  }
  return { classes: /^<div data-card-head="true" class="([^"]*)"/.exec(html.slice(from))![1].replaceAll('&amp;', '&').split(' '), seen: seen.trim(), read: read.trim(), gone: gone.trim(), title: title.trim(), buttons, picture }
}

/**
 * A card's box with the attributes and the style it is marked with, in a layout `room` + 95 px tall (79 px down,
 * 16 px clear of the foot); and a card, its rows first, whose height follows the tightening, which scrolls (`scroll`
 * calls what listens), and whose head is 57 px tall, 35 tucked, and pinned (`position`, read through
 * `computedPosition`).
 */
function fakeBox(room: number, natural: number, tight: number) {
  const marks = new Set<string>()
  const styles = new Map<string, string>()
  const layout = { clientHeight: room + 95, panel: null as { offsetTop: number; offsetHeight: number } | null, asked: [] as string[] }
  const box = {
    clientHeight: room,
    offsetTop: 79,
    get offsetHeight() {
      return this.clientHeight
    },
    parentElement: Object.assign(layout, { querySelector: (selector: string) => (layout.asked.push(selector), layout.panel) }),
    hasAttribute: (name: string) => marks.has(name),
    setAttribute: (name: string) => void marks.add(name),
    removeAttribute: (name: string) => void marks.delete(name),
    toggleAttribute: (name: string, on?: boolean) => {
      if (on ?? !marks.has(name)) marks.add(name)
      else marks.delete(name)
      return marks.has(name)
    },
    style: Object.assign(styles, {
      setProperty: (name: string, value: string) => void styles.set(name, value),
      removeProperty: (name: string) => (styles.delete(name), ''),
    }),
  }
  const rows = { name: 'rows' }
  // Each time the head is measured, how far down what follows it starts: never less than the whole head.
  const flows: number[] = []
  const head = {
    whole: 57,
    position: 'sticky',
    get height() {
      return marks.has('data-tucked') ? 35 : this.whole
    },
    getBoundingClientRect() {
      flows.push(this.height + (marks.has('data-tucked') ? Number.parseFloat(styles.get('--head-tuck') ?? '0') : 0))
      return { height: this.height }
    },
  }
  // Each time the card's height is read, whether the box still kept a tucked head's marks.
  const measured: boolean[] = []
  const listening = new Map<string, () => void>()
  const card = {
    firstElementChild: rows,
    lastElementChild: { name: 'end' },
    scrollTop: 0,
    get scrollHeight() {
      measured.push(marks.has('data-tucked') || styles.has('--head-tuck'))
      return marks.has('data-short') ? tight : natural
    },
    querySelector: (selector: string) => (selector === '[data-card-head]' ? head : null),
    addEventListener: (type: string, listener: () => void) => void listening.set(type, listener),
    removeEventListener: (type: string, listener: () => void) => void (listening.get(type) === listener && listening.delete(type)),
    scroll(to: number) {
      this.scrollTop = to
      listening.get('scroll')?.()
    },
  }
  return { box, card, rows, head, marks, layout, listening, flows, measured }
}

/** What Chrome computes for the fakes' elements, as far as read: a head's own `position`. For the test calling it. */
function computedPosition() {
  vi.stubGlobal('getComputedStyle', (element: { position: string }) => ({ position: element.position }))
  onTestFinished(() => void vi.unstubAllGlobals())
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

  it('tucks its head to one line once its rows are scrolled where its room is low, without moving them', async () => {
    const { tuckHead, TUCK_AFTER, UNTUCK_AT } = await import('./cardFit')
    expect([TUCK_AFTER, UNTUCK_AT]).toEqual([12, 4])
    computedPosition()
    const fake = fakeBox(200, 385, 345)
    const { box, card, head, marks } = fake
    type Tuck = Parameters<typeof tuckHead>
    const tuck = (again = false) => tuckHead(box as unknown as Tuck[0], card as unknown as Tuck[1], again)
    // The rows start where the head's whole height and the margin under it end: the same tucked or not.
    const rowsAt = () => head.height + Number.parseFloat(box.style.get('--head-tuck') ?? '0')
    const at = (top: number) => {
      card.scrollTop = top
      tuck()
      expect(rowsAt(), `at ${top}`).toBe(head.whole)
      return marks.has('data-tucked')
    }
    // With room enough it never tucks.
    expect(at(100)).toBe(false)
    // Low: whole at the top, tucked once scrolled past the start, whole again back at the top.
    marks.add('data-low')
    expect([0, 6, 12].map(at)).toEqual([false, false, false])
    expect(at(13)).toBe(true)
    expect(box.style.get('--head-tuck')).toBe('22px')
    expect([40, 12, 8, 5].map(at)).toEqual([true, true, true, true])
    expect(at(4)).toBe(false)
    expect(box.style.has('--head-tuck')).toBe(false)
    expect([10, 30].map(at)).toEqual([false, true])
    // Not pinned (a window under 500 px tall, where it scrolls away with the rows): whole, however far scrolled.
    head.position = 'static'
    tuck(true)
    expect(marks.has('data-tucked')).toBe(false)
    expect([13, 40].map(at)).toEqual([false, false])
    head.position = 'sticky'
    expect(at(40)).toBe(true)
    // Fitted anew, measured again: a whole head 3 px taller gives up 3 px more; to the fraction of a px Chrome lays
    // it out in, so the rows do not move by what rounding would drop.
    head.whole = 60
    tuck(true)
    expect(box.style.get('--head-tuck')).toBe('25px')
    expect(rowsAt()).toBe(60)
    head.whole = 56.796875
    tuck(true)
    expect(box.style.get('--head-tuck')).toBe('21.796875px')
    expect(rowsAt()).toBe(56.796875)
    // The room no longer low: whole again, wherever it is scrolled.
    marks.delete('data-low')
    tuck(true)
    expect(marks.has('data-tucked')).toBe(false)
    expect(rowsAt()).toBe(56.796875)
    // Nor shorter while it is measured: Chrome pulled a card scrolled near its end back by what the head gave up.
    expect(fake.flows.length).toBeGreaterThan(4)
    expect(Math.min(...fake.flows)).toBeGreaterThanOrEqual(56.796875)
  })

  it('is fitted as each card is drawn, and again as its box or its rows change size, until it goes', async () => {
    const { watchCard } = await import('./cardFit')
    computedPosition()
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
      // Its room low (a window 600 px tall): scrolled past the start its head tucks, and stops tucking once it goes.
      overOps(fake, 600, 117)
      fire[0]()
      expect([...fake.marks].sort()).toEqual(['data-low', 'data-short'])
      fake.card.scroll(20)
      expect(fake.marks.has('data-tucked')).toBe(true)
      fake.card.scroll(0)
      expect(fake.marks.has('data-tucked')).toBe(false)
      // Tucked, then the room grows past low: whole again, though still scrolled.
      fake.card.scroll(20)
      expect(fake.marks.has('data-tucked')).toBe(true)
      overOps(fake, 800, 117)
      fire[0]()
      expect(fake.marks.has('data-tucked')).toBe(false)
      stop?.()
      expect(stopped).toBe(1)
      expect(fake.listening.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('measures a card just shown with its head whole, though the card before it left its own tucked', async () => {
    const { watchCard } = await import('./cardFit')
    computedPosition()
    // Without a ResizeObserver (as here): fitted once as it is shown, its head tucked as its rows scroll, until it goes.
    expect(typeof ResizeObserver).toBe('undefined')
    const fake = fakeBox(200, 385, 345)
    fake.marks.add('data-low').add('data-tucked')
    fake.box.style.setProperty('--head-tuck', '22px')
    type Watched = Parameters<typeof watchCard>
    const stop = watchCard(fake.box as unknown as Watched[0], fake.card as unknown as Watched[1])
    expect(fake.measured).toEqual([false])
    expect([...fake.marks].sort()).toEqual(['data-low', 'data-short'])
    expect(fake.box.style.has('--head-tuck')).toBe(false)
    fake.card.scroll(20)
    expect(fake.marks.has('data-tucked')).toBe(true)
    fake.card.scroll(0)
    expect(fake.marks.has('data-tucked')).toBe(false)
    stop()
    expect(fake.listening.size).toBe(0)
    fake.card.scroll(20)
    expect(fake.marks.has('data-tucked')).toBe(false)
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
    await import('../../testing/warehouse')
    const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
    primeWorld()
    const { DetailPanel } = await import('./DetailPanel')
    const { OpsPanel } = await import('./OpsPanel')
    const panel = renderToStaticMarkup(createElement(DetailPanel))
    expect(panel).toMatch(/^<div class="group\/card absolute /)
    // Where the head tucks, the scroll keeps no anchor: Chrome moved a card scrolled to 20 px to 64 as the head tucked.
    expect(panel).toMatch(/<div [^>]*data-card="[^"]+"[^>]*class="card [^"]*\bgroup-data-\[low\]\/card:\[overflow-anchor:none\]/)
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
      // Where the room is low the head stays pinned and whole at the top; scrolled, it is tucked to one line: the
      // card's name and its buttons, the rest still read out, its whole height kept in the flow.
      const head = tuckedHead(html)
      expect(head.classes, name).toContain('sticky')
      expect(head.classes, name).toContain('group-data-[tucked]/card:[&+*]:mt-(--head-tuck)')
      expect(html.slice(html.indexOf('<div data-card-head')), name).not.toMatch(/^[^]*?group-data-\[low\]\/card:[^]*?aria-label/)
      expect(head.seen, name).toBe(head.title)
      expect(head.title, name).not.toBe('')
      expect(head.read.length, name).toBeGreaterThan(head.title.length)
      // Only a picture goes: the network's badge is the only one with words, which its name says again.
      expect(head.gone, name).toBe(name === 'network' ? 'ALL' : '')
      expect(head.picture, name).toBe(false)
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
