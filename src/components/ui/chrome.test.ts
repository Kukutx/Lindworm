import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openerStep } from './returnFocus'
import { PHONE_TOOLS, phoneToolsFit, withoutKey } from './toolbar'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// The style sheet as shipped, read from disk.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const css = fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8')

// Drawn on the server over a fresh world; `phone` makes the layout's media query match, as on a phone.
async function fresh(phone = false) {
  vi.resetModules()
  await import('../../testing/warehouse')
  if (phone) {
    const { phoneQuery } = await import('../../app/layout')
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === phoneQuery(), addEventListener() {}, removeEventListener() {} }))
  }
  const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
  const { useStore } = await import('../../store/useStore')
  primeWorld()
  const draw = <P extends object>(component: FunctionComponent<P>, props?: P) => renderToStaticMarkup(createElement(component as FunctionComponent<object>, props ?? {}))
  // Drawing on the server reads the store's initial state, so that is the state these draws see.
  const show = (state: object) => Object.assign(useStore.getInitialState(), state)
  return { useStore, draw, show }
}

describe('keyboard focus in the panels', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws the ring inside the rows of a list that cuts off what is outside it', async () => {
    const { draw, show } = await fresh()
    const { OpsPanel } = await import('./OpsPanel')
    show({ tab: 'forklifts' })
    expect(draw(OpsPanel)).toMatch(/id="ops-panel"[^>]*class="[^"]*\binset-focus\b[^"]*overflow-y-auto/)
  })

  it('and inside the tabs of the phone sheet, a strip that scrolls sideways', async () => {
    const { draw, show } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ tab: 'docks', selection: null })
    expect(draw(PhoneSheet)).toMatch(/role="tablist"[^>]*class="[^"]*\binset-focus\b[^"]*overflow-x-auto/)
  })

  it('brings what the keyboard reaches in a scrolling list or card into view with room for its ring, as the sheet body and the card scroll', async () => {
    // The ring every control has: its width and how far out it is drawn.
    const base = css.slice(css.indexOf('@layer base {'))
    const ring = /:focus-visible \{\s*outline: (\d+)px solid var\(--color-brand\);\s*outline-offset: (\d+)px;/.exec(base)!
    const out = Number(ring[1]) + Number(ring[2])
    // In the components layer, ahead of the list whose foot keeps more for its shadow (`.fade-more`), which then wins.
    const layer = css.slice(css.indexOf('@layer components {'))
    const room = /\.thin-scroll \{\s*scroll-padding-block: (\d+)px;\s*\}/.exec(layer)
    expect(room, 'scroll padding on the scrolling lists and cards').not.toBeNull()
    expect(Number(room![1])).toBeGreaterThan(out)
    expect(layer.indexOf('.fade-more {')).toBeGreaterThan(layer.indexOf('.thin-scroll {'))
    // The phone sheet's body (its lists and a card) and the desktop's card are such scrollers.
    const { draw, show } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ tab: 'docks', selection: null, sheet: true })
    expect(draw(PhoneSheet)).toMatch(/id="sheet-body"[^>]*class="thin-scroll /)
    const { DetailPanel } = await import('./DetailPanel')
    expect(renderToStaticMarkup(createElement(DetailPanel))).toMatch(/class="card thin-scroll [^"]*overflow-y-auto/)
  })

  it("leaves a phone card's rows where they are as the keyboard reaches its pinned head, which keeps its ring whole there", async () => {
    const base = css.slice(css.indexOf('@layer base {'))
    const ring = /:focus-visible \{\s*outline: (\d+)px solid var\(--color-brand\);\s*outline-offset: (\d+)px;/.exec(base)!
    const out = Number(ring[1]) + Number(ring[2])
    const { draw, show } = await fresh(true)
    const { world } = await import('../../domains/warehouse/sim/world')
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ selection: { kind: 'truck', id: world.trucks[0].id }, sheet: true })
    const body = /id="sheet-body"[^>]*class="([^"]*)"/.exec(draw(PhoneSheet))![1].split(' ')
    // The head pins at the body's top padding: no more room is asked for above what is reached than that, and it holds the ring.
    const pad = Number(/^pt-\[(\d+)px\]$/.exec(body.find((c) => c.startsWith('pt-'))!)![1])
    const room = body.find((c) => c.startsWith('scroll-pt-'))
    expect(room).toBe(`scroll-pt-[${pad}px]`)
    expect(pad).toBeGreaterThanOrEqual(out)
  })

  it("shows the ring of a card head's buttons whole over the cover above the head, which keeps rows from showing there", async () => {
    const { draw, show } = await fresh()
    const { world } = await import('../../domains/warehouse/sim/world')
    const { TruckDetail } = await import('../../domains/warehouse/panels/details')
    const truck = world.trucks[0]
    show({ selection: { kind: 'truck', id: truck.id } })
    const head = /<div data-card-head="[^"]*" class="([^"]*)"/.exec(draw(TruckDetail, { truck }))![1].split(' ')
    // The cover is the head's own, drawn with it over the rows (the head is pinned, and stacks its own), but beneath its
    // buttons, as a positioned box would otherwise be drawn over them and the top of their ring.
    expect(head).toContain('sticky')
    expect(head.some((c) => /^z-\[[1-9]\d*\]$/.test(c))).toBe(true)
    expect(head).toContain('before:absolute')
    expect(head).toContain('before:bottom-full')
    expect(head.some((c) => /^before:-z-\d+$/.test(c))).toBe(true)
  })

  it('draws the phone sheet handle\'s ring inside it, round the sheet\'s corners: as wide as the screen, its edges would cut it', async () => {
    const { draw, show } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ tab: 'docks', selection: null })
    const handle = /<button data-sheet-handle="[^"]*" class="([^"]*)"/.exec(draw(PhoneSheet))![1].split(' ')
    expect(handle).toEqual(expect.arrayContaining(['w-full', 'rounded-t-[20px]', 'focus-visible:-outline-offset-2']))
    expect(draw(PhoneSheet)).toMatch(/<section class="sheet [^"]*rounded-t-\[20px\]/)
  })

  it('leaves the site plates on the map out of the Tab order, still buttons with their names', async () => {
    await fresh()
    const { SitePlate } = await import('../../scene/Overlays')
    const { SITES } = await import('../../domains/warehouse/data/sites')
    for (const card of [false, true]) {
      const html = renderToStaticMarkup(createElement(SitePlate, { id: 'WH-02', card, on: false, onOpen: () => {} }))
      expect(html).toMatch(/^<button tabindex="-1"/)
      expect(html).toContain(`>${SITES['WH-02'].name}<`)
    }
  })
})

describe('the operations list on a desktop', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("keeps a two-digit load on one line beside the chip, a truck's id and its carrier's name whole, and a forklift's task its room", async () => {
    const { draw, show } = await fresh()
    const { OpsPanel } = await import('./OpsPanel')
    const px = (cls: string, name: string) => Number(new RegExp(`(?:^|\\s)${name}-\\[(\\d+(?:\\.\\d+)?)px\\]`).exec(cls)?.[1] ?? 0)
    /** A row's cells as drawn: its bay or id, its text, its chip and its figure; then a 14 px chevron. */
    const columns = (tab: 'docks' | 'forklifts', kind: string, has: string) => {
      show({ tab, selection: null })
      const html = draw(OpsPanel)
      const panel = /data-panel="ops"[^>]*class="([^"]*)"/.exec(html)![1]
      const [, row, cells] = [...html.matchAll(new RegExp(`<button data-pick="${kind}:[^"]*" class="([^"]*)">(.*?)</button>`, 'g'))].find((m) => m[2].includes(has))!
      const classes = [...cells.matchAll(/class="([^"]*)"/g)].map((m) => m[1])
      const head = classes[0]
      const chip = classes.find((c) => /\brounded-md\b/.test(c) && /\bw-\[/.test(c))!
      const tail = classes.find((c) => /^tnum shrink-0 /.test(c))!
      expect(head).toMatch(/^w-\[\d+px\] shrink-0/)
      const inner = px(panel, 'w') - 2 * px(panel, 'px') - px(row, 'pl') - px(row, 'pr')
      return { cells, figure: px(tail, 'w') - px(tail, 'pl'), text: inner - px(head, 'w') - px(chip, 'w') - px(tail, 'w') - 14 - 4 * px(row, 'gap') }
    }
    // Measured on the page (Inter at 10.5 and 11.5 px): "18/18 pallets" (any two digits each side) 66.4 px, Chinese
    // "18/18 托盘" 54.8; a truck and its carrier up to 125.7 ("TRK-2163 · Cargoviva", the longest built in, is some 3 px less),
    // after a 6 px dot and a 7 px gap.
    const bay = columns('docks', 'dock', 'pallets')
    expect(bay.figure).toBeGreaterThanOrEqual(66.4)
    expect(bay.text).toBeGreaterThanOrEqual(125.7 + 6 + 7)
    // And never over two lines, whatever a backend's figures (it may spill into the gap before the chevron).
    expect(bay.cells).toMatch(/<span class="mt-\[3px\] block leading-\[1\.1\] whitespace-nowrap">/)
    // A forklift's charge ("100%", 30.8 px) leaves its task the room it had: "出库 2：TRK-2229 装车" is some 140 px, and 148 was asked for before.
    const forklift = columns('forklifts', 'forklift', '%')
    expect(forklift.figure).toBeGreaterThanOrEqual(30.8)
    expect(forklift.text).toBeGreaterThanOrEqual(148)
  })
})

describe('the menus and the shortcut list', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('name a tool without the key in brackets, which the menu shows at the right', () => {
    expect(withoutKey('Switch to isometric (P)')).toBe('Switch to isometric')
    expect(withoutKey('切换为等距（P）')).toBe('切换为等距')
    expect(withoutKey('Keyboard shortcuts (?)')).toBe('Keyboard shortcuts')
    expect(withoutKey('Rotate left')).toBe('Rotate left')
  })

  it('give each key the name its button has', async () => {
    const { draw, show } = await fresh()
    const { ShortcutsHelp } = await import('./ShortcutsHelp')
    const { CameraControls } = await import('./CameraControls')
    show({ help: true })
    const help = draw(ShortcutsHelp)
    const named = (key: string) => help.match(new RegExp(`>${key.replace(/[?+]/g, '\\$&')}</kbd></span><span[^>]*>([^<]+)<`))?.[1]
    const titles = [...draw(CameraControls).matchAll(/title="([^"]+)"/g)].map((m) => withoutKey(m[1]))
    for (const key of ['Q', 'E', 'H']) expect(titles).toContain(named(key))
    expect([named('Q'), named('E'), named('H')]).toEqual(['Rotate left', 'Rotate right', 'Reset view'])
  })

  it('offers the keyboard shortcuts while a mouse or trackpad is there, following a 2-in-1 as it changes', async () => {
    let fine = true
    vi.resetModules()
    await import('../../testing/warehouse')
    vi.stubGlobal('matchMedia', (text: string) => ({
      get matches() {
        return text === '(any-pointer: fine)' && fine
      },
      addEventListener() {},
      removeEventListener() {},
    }))
    try {
      const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
      const { CameraControls } = await import('./CameraControls')
      primeWorld()
      const draw = () => renderToStaticMarkup(createElement(CameraControls))
      expect(draw()).toContain('aria-label="Keyboard shortcuts (?)"')
      // Its keyboard taken off, the same page: the tool goes, and comes back with it.
      fine = false
      expect(draw()).not.toContain('Keyboard shortcuts')
      fine = true
      expect(draw()).toContain('aria-label="Keyboard shortcuts (?)"')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('label the clock\'s speed in the desktop\'s More menu, as the theme and the language are', async () => {
    const { draw } = await fresh()
    const { MenuItems } = await import('./MoreMenu')
    const html = draw(MenuItems, { onDone: () => {}, desk: true })
    for (const label of ['Simulation speed', 'Theme', 'Language']) expect(html).toMatch(new RegExp(`<span class="[^"]*text-ink-2[^"]*">${label}</span>`))
  })
})

describe('the phone\'s More menu', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('puts the clock beside who is signed in only where the menu is wide enough, and keeps its controls whole', async () => {
    const { draw } = await fresh(true)
    const { MenuItems } = await import('./MoreMenu')
    const html = draw(MenuItems, { onDone: () => {} })
    // Wide (a phone on its side): beside the name. Narrow (312 px): on a line of its own, the role uncut.
    expect(html).toMatch(/<span class="hidden @min-\[300px\]:flex"><div title="Built-in demo simulation"/)
    expect(html).toMatch(/<div class="flex px-\[10px\] pt-\[5px\] pb-\[3px\] @min-\[300px\]:hidden"><div title="Built-in demo simulation"/)
    // The speed's four options never squeezed past the menu's edge: the label wraps instead.
    expect(html).toMatch(/Simulation speed<\/span><div class="[^"]*\bmin-w-fit\b/)
  })
})

describe('the top bar', () => {
  it('is solid on the low rendering tier, as the cards are', async () => {
    const { draw } = await fresh()
    const { TopBar } = await import('./TopBar')
    expect(draw(TopBar)).toMatch(/<header class="[^"]*\btop-bar\b/)
    const low = css.match(/:root\[data-tier='low'\] \.top-bar \{([^}]*)\}/)?.[1] ?? ''
    expect(low).toContain('backdrop-filter: none')
    expect(css).not.toMatch(/backdrop-blur/)
  })

  it('says which language is on, and writes each language\'s name in that language, in the bar and in the More menu', async () => {
    const { draw, show } = await fresh()
    const { TopBar } = await import('./TopBar')
    const { MenuItems } = await import('./MoreMenu')
    show({ lang: 'en' })
    const choices = (html: string) => {
      const group = html.slice(html.indexOf('aria-label="Language"'))
      return [...group.matchAll(/<button([^>]*)>(?:<span[^>]*>)?(EN|中)</g)].slice(0, 2).map((m) => ({ label: m[2], pressed: /aria-pressed="(\w+)"/.exec(m[1])?.[1], lang: /\blang="([^"]+)"/.exec(m[1])?.[1] }))
    }
    const want = [
      { label: 'EN', pressed: 'true', lang: 'en' },
      { label: '中', pressed: 'false', lang: 'zh-CN' },
    ]
    expect(choices(draw(TopBar))).toEqual(want)
    expect(choices(draw(MenuItems, { onDone: () => {}, desk: true }))).toEqual(want)
  })
})

describe('the dark theme', () => {
  it("draws the lists' carrier dots with the colour it gives them (dotStyle, index.css)", async () => {
    const { draw, show } = await fresh()
    const { OpsPanel } = await import('./OpsPanel')
    for (const tab of ['trucks', 'docks'] as const) {
      show({ tab })
      const dots = draw(OpsPanel).match(/<span class="[^"]*rounded-full[^"]*" style="[^"]*"/g) ?? []
      expect(dots.length, tab).toBeGreaterThan(0)
      for (const dot of dots) expect(dot, tab).toMatch(/^<span class="carrier-dot [^"]*" style="--dot:#[0-9a-f]{6};--dot-dark:#[0-9a-f]{6}"/)
    }
    // The rows a dot sits on are the surfaces its colour is worked out for (DARK_SURFACES): the chosen row brand-50,
    // the others the hover colour under the pointer.
    const { DARK_SURFACES } = await import('./contrast')
    expect(Object.keys(DARK_SURFACES)).toEqual(expect.arrayContaining(['--color-brand-50', '--color-hover']))
    show({ tab: 'trucks' })
    const pick = /data-pick="(\w+):([^"]+)"/.exec(draw(OpsPanel))!
    show({ tab: 'trucks', selection: { kind: pick[1], id: pick[2] } })
    const rows = draw(OpsPanel).match(/<button data-pick="[^"]*" class="[^"]*"/g) ?? []
    expect(rows.length).toBeGreaterThan(1)
    for (const row of rows) expect(row.split(/[\s"]+/).filter((c) => c === 'bg-brand-50' || c === 'hover:bg-hover'), row).toEqual([row.includes(`data-pick="${pick[1]}:${pick[2]}"`) ? 'bg-brand-50' : 'hover:bg-hover'])
  })

  it('hatches a booked bar with light stripes, which show on its dark panel whatever the carrier\'s colour', () => {
    expect(css).toMatch(/\.timeline-bar--booked \{[^}]*color-mix\(in srgb, var\(--bar\) 62%, var\(--hatch\)\)/)
    const dark = css.slice(css.indexOf(":root[data-theme='dark'] {"))
    expect(dark.slice(0, dark.indexOf('}'))).toMatch(/--hatch: #c9d2ea;/)
  })
})

describe('more below', () => {
  it('a list that scrolls marks its foot with a shadow, not by fading its last row', async () => {
    const { draw } = await fresh()
    const { OpsPanel } = await import('./OpsPanel')
    expect(draw(OpsPanel)).toMatch(/id="ops-panel"[^>]*>.*<div class="card-end" aria-hidden="true"><\/div><\/div>/)
    expect(css).not.toMatch(/mask-image/)
    // Short and soft: 8 px, fading out steeply from its edge, in both themes lighter than the slab it was (0.16, 0.5 at 12 px).
    const shade = css.slice(css.indexOf('.card-end::before {'))
    const rule = shade.slice(0, shade.indexOf('}'))
    expect(rule).toMatch(/height: 8px;/)
    expect(rule).toMatch(/linear-gradient\(\s*to top,\s*var\(--scroll-shade\),\s*color-mix\(in srgb, var\(--scroll-shade\) 50%, transparent\) 22%,[^;]*transparent\s*\);/)
    const alpha = (block: string) => Number(/--scroll-shade: rgb\([^/]+\/ ([\d.]+)\);/.exec(block)![1])
    expect(alpha(css.slice(css.indexOf(':root {')))).toBeLessThanOrEqual(0.1)
    expect(alpha(css.slice(css.indexOf(":root[data-theme='dark'] {")))).toBeLessThanOrEqual(0.32)
  })
})

describe('closing a card', () => {
  it('gives the focus back to what opened it only when the keyboard was in the card', () => {
    // A first pick takes what had the focus; one from outside the card takes it again; one inside keeps it.
    expect(openerStep(false, true, false)).toBe('take')
    expect(openerStep(false, true, true)).toBe('take')
    expect(openerStep(true, true, false)).toBe('take')
    expect(openerStep(true, true, true)).toBe('keep')
    // Cleared from inside the card, whose buttons go with it: back to the opener. From elsewhere: left alone.
    expect(openerStep(true, false, true)).toBe('return')
    expect(openerStep(true, false, false)).toBe('drop')
  })
})

describe('search', () => {
  it('takes two presses of Esc to leave: the first clears what was typed', async () => {
    const { escapeStep } = await import('./roving')
    expect(escapeStep('TRK')).toBe('clear')
    expect(escapeStep('')).toBe('leave')
  })
})

describe('search results', () => {
  it('mark the kind with an icon, named for screen readers, and name the site at the right', async () => {
    const { draw } = await fresh()
    const { SearchResults } = await import('./TopBar')
    const { searchWorld } = await import('../../domains/warehouse/sim/search')
    const { world } = await import('../../domains/warehouse/sim/world')
    const truck = world.trucks.find((t) => t.phase !== 'scheduled')!
    const html = draw(SearchResults, { q: truck.id, hits: searchWorld(truck.id), cursor: 0, onChoose: () => {}, onCursor: () => {} })
    expect(html).toContain('<span class="sr-only">Truck</span>')
    expect(html).not.toMatch(/w-\[58px\]/)
    expect(html).toMatch(new RegExp(`>${truck.siteId}</span></button>`))
    // A bay's words were its site alone: the site stands at the right, not twice.
    const dock = world.docks[0]
    const bay = draw(SearchResults, { q: dock.label, hits: searchWorld(dock.label).filter((h) => h.ref.id === dock.id), cursor: 0, onChoose: () => {}, onCursor: () => {} })
    expect(bay.split(`>${dock.siteId}<`).length - 1).toBe(1)
    // Nor at the end of a forklift's words, after its driver.
    const forklift = world.forklifts[0]
    const fl = draw(SearchResults, { q: forklift.id, hits: searchWorld(forklift.id).filter((h) => h.ref.id === forklift.id), cursor: 0, onChoose: () => {}, onCursor: () => {} })
    expect(fl).toContain(`>${forklift.operator}<`)
    expect(fl.split(forklift.siteId).length - 1).toBe(1)
  })
})

describe('a touch screen given the desktop layout', () => {
  it('has a variant for a finger\'s 44 px, and the controls take it', async () => {
    expect(css).toMatch(/@custom-variant touch \{\s*@media \(pointer: coarse\) \{\s*&:where\(\[data-layout='desktop'\] \*\)/)
    const { draw, show } = await fresh()
    const { OpsPanel } = await import('./OpsPanel')
    const { CameraControls } = await import('./CameraControls')
    show({ tab: 'docks' })
    const ops = draw(OpsPanel)
    expect(ops).toMatch(/role="tab"[^>]*class="[^"]*touch:h-\[40px\]/)
    expect(ops).toMatch(/data-pick="dock:[^"]*" class="[^"]*touch:h-\[44px\]/)
    expect(draw(CameraControls)).toMatch(/aria-label="Zoom in"[^>]*class="[^"]*touch:h-\[44px\]/)
  })

  it('taps in 44 px the controls that would crowd a card if drawn so, drawn at their mouse size', async () => {
    // An invisible box at least 44 px square, centred on the control.
    expect(css).toMatch(/@utility hit-area \{\s*position: relative;\s*&::before \{[^}]*position: absolute;[^}]*width: max\(100%, 44px\);\s*height: max\(100%, 44px\);\s*translate: -50% -50%;/)
    const { draw, show } = await fresh()
    const { world } = await import('../../domains/warehouse/sim/world')
    const { TruckDetail, SiteDetail } = await import('../../domains/warehouse/panels/details')
    const { OpsPanel } = await import('./OpsPanel')
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done > 0 && t.done < t.total)!
    show({ selection: { kind: 'truck', id: truck.id } })
    const card = draw(TruckDetail, { truck })
    // The head's buttons: 26 px as with a mouse, their boxes 44 px apart, centre to centre (26 + 18), so none overlaps.
    const buttons = [...card.matchAll(/<button title="(Centre on this|Follow|Close)"[^>]*class="([^"]*)"/g)]
    expect(buttons.map((b) => b[1])).toEqual(['Centre on this', 'Follow', 'Close'])
    for (const [, , cls] of buttons) {
      expect(cls).toContain('h-[26px] w-[26px]')
      expect(cls).toContain('touch:hit-area')
      expect(cls).not.toMatch(/touch:(h|w)-\[44px\]/)
    }
    expect(card).toMatch(/class="flex gap-\[5px\] phone:gap-\[6px\] touch:gap-\[18px\]"><button title="Centre on this"/)
    // An action at the foot, and a link in a row.
    expect(card).toMatch(/<button[^>]*class="[^"]*h-\[27px\][^"]*touch:hit-area[^"]*"[^>]*>Depart now<\/button>/)
    expect(card).toMatch(/<button class="[^"]*touch:hit-area"[^>]*>Bay \d<\/button>/)
    expect(draw(SiteDetail, { id: 'WH-02' as const })).toMatch(/<button class="[^"]*h-\[30px\][^"]*touch:hit-area[^"]*">.*Step inside<\/button>/)
    show({ tab: 'docks' })
    expect(draw(OpsPanel)).toMatch(/role="tab"[^>]*class="[^"]*touch:h-\[40px\][^"]*touch:hit-area/)
    // Rows one above the other cannot share a tap box: the network card's sites are 44 px tall.
    const { NetworkDetail } = await import('../../domains/warehouse/panels/details')
    const sites = draw(NetworkDetail).match(/<button class="[^"]*h-\[38px\][^"]*"/g) ?? []
    expect(sites).toHaveLength(5)
    for (const row of sites) expect(row).toContain('touch:h-[44px]')
  })

  it('fits fewer of the bigger camera tools in the same room', async () => {
    const { TOUCH_BUTTON, toolsThatFit } = await import('./toolbar')
    expect(toolsThatFit([2, 3, 2, 3, 1], 389)).toBe(11)
    expect(toolsThatFit([2, 3, 2, 3, 1], 389, TOUCH_BUTTON)).toBe(7)
  })
})

describe('the phone sheet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is no wider than a sheet on a wide screen, centred, and as wide as the screen until 48 px of map show beside it', async () => {
    const { draw, show } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ tab: 'docks', selection: null })
    const section = draw(PhoneSheet).match(/<section class="(sheet [^"]*)"/)![1].split(' ')
    expect(section).toContain('mx-auto')
    // 640 px and a margin of 48 either side; below that, slivers of map beside the sheet only look cut.
    expect(section).toContain(`@min-[${640 + 2 * 48}px]:max-w-[640px]`)
    expect(section.filter((c) => c.endsWith('max-w-[640px]'))).toHaveLength(1)
  })

  it("lines up the top bar's row and the KPI strip with it on a wide screen, so the layout is not a phone's stretched", async () => {
    const { draw, show } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    const { TopBar } = await import('./TopBar')
    const { KpiCards } = await import('./KpiCards')
    show({ tab: 'docks', selection: null })
    const classes = (html: string, tag: RegExp) => html.match(tag)![1].split(' ')
    const [, from, width] = draw(PhoneSheet).match(/<section class="sheet [^"]*@min-\[(\d+)px\]:max-w-\[(\d+)px\]/)!.map(Number)
    // The bar spans the screen; its row is the sheet's width from where the sheet is, centred, and its menus span the row.
    const header = classes(draw(TopBar), /<header class="([^"]*)"/)
    const row = classes(draw(TopBar), /<header[^>]*><div class="([^"]*)"/)
    expect(header).toContain('inset-x-0')
    expect(header.some((c) => /^(px|flex|gap)/.test(c))).toBe(false)
    expect(row).toEqual(expect.arrayContaining(['relative', 'mx-auto', 'flex', 'px-[6px]', `@min-[${from}px]:max-w-[${width}px]`]))
    // The strip keeps the 8 px it has from a phone's edges inside that width.
    const strip = classes(draw(KpiCards), /<div data-kpi="true" class="([^"]*)"/)
    expect(strip).toEqual(expect.arrayContaining(['phone:inset-x-[8px]', `phone:@min-[${from}px]:mx-auto`, `phone:@min-[${from}px]:max-w-[${width - 16}px]`]))
  })

  it('has a handle a finger can take: 36 px, and 8 more above the sheet', async () => {
    const { draw } = await fresh(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    expect(draw(PhoneSheet)).toMatch(/data-sheet-handle="true" class="[^"]*\bh-\[36px\][^"]*before:-top-\[8px\] before:h-\[8px\]/)
  })
})

describe('the phone camera controls', () => {
  it('stand in a column, in a row where the column does not fit, or make way', () => {
    expect(phoneToolsFit(Infinity)).toBe('column')
    expect(phoneToolsFit(PHONE_TOOLS.column)).toBe('column')
    expect(phoneToolsFit(PHONE_TOOLS.column - 1)).toBe('row')
    // A phone on its side, 312 px tall at 125 % text, with the sheet collapsed: 312 - 128 - 98.
    expect(phoneToolsFit(312 - 128 - 98)).toBe('row')
    expect(phoneToolsFit(PHONE_TOOLS.row - 1)).toBe('none')
  })
})

describe('the desktop camera controls', () => {
  it('stand beside the card, and without one at the edge where it would be, over the operations panel', async () => {
    const { draw } = await fresh()
    const { CameraControls } = await import('./CameraControls')
    const { config, resolveConfig } = await import('../../app/config')
    const column = () => draw(CameraControls).match(/^<div class="[^"]*" style="([^"]*)"/)![1]
    // The card is 26 px in from the right and 337 wide (DetailPanel); the operations panel 26 px in too (OpsPanel).
    expect(column()).toBe('top:79px;right:373px')
    const was = { ...config.features }
    try {
      Object.assign(config.features, resolveConfig({}, {}, '?features=-detail').features)
      expect(column()).toBe('top:79px;right:26px')
    } finally {
      Object.assign(config.features, was)
    }
  })
})

describe('the panels a hall is framed clear of as drawn', () => {
  // Text checks: the tests have no DOM to lay them out in (the store's side: useStore.test.ts).
  const effectOf = (file: string, deps: string) => {
    const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8')
    const at = source.indexOf(`}, ${deps})`)
    return { source, effect: source.slice(source.lastIndexOf('useLayoutEffect(', at), at) }
  }
  const measures = (effect: string, call: string, el: string) => {
    expect(effect).toContain(`const measure = (fresh = false) => ${call}`)
    expect(effect).toContain('measure(true)')
    expect(effect).toMatch(new RegExp(`new ResizeObserver\\(\\(\\) => measure\\(\\)\\)[\\s\\S]*watch\\.observe\\(${el}\\)`))
  }

  it('measure the banner as it is drawn with the hall, in either layout, and again as it changes', () => {
    const { source, effect } = effectOf('./InsideBanner.tsx', '[inside, phone, side]')
    expect(effect).toContain('if (!inside || !el) return')
    measures(effect, 'bannerMeasured(inside, el.offsetWidth, el.offsetHeight, fresh)', 'el')
    expect(source).toMatch(/<motion\.div\s+ref=\{box\}/)
  })

  it("measure the desktop's camera controls and its right-hand card as drawn, at once with a hall stepped into, and again as they change", () => {
    // The column through useDrawnSize (hooks/useHeight.ts), once its room is measured (hooks/measureOrder.test.ts).
    const tools = fs.readFileSync(new URL('./CameraControls.tsx', import.meta.url), 'utf8')
    expect(tools).toContain("const reportTools = (w: number, h: number, fresh: boolean) => deskMeasured('tools', w, h, fresh)")
    expect(tools).toContain('useDrawnSize(card, room !== Infinity, inside, reportTools)')
    measures(effectOf('../../hooks/useHeight.ts', '[el, ready, key, report]').effect, 'report(node.offsetWidth, node.offsetHeight, fresh)', 'node as unknown as Element')
    expect(tools).toMatch(/<motion\.div\s+ref=\{card\}\s+initial=\{\{ opacity: 0, x: 10 \}\}\s+animate=\{\{ opacity: 1, x: 0 \}\}\s+transition=\{\{ duration: 0\.5, delay: 0\.3/)
    const card = effectOf('./DetailPanel.tsx', '[key, inside]')
    expect(card.effect).toContain('panel.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)')
    measures(card.effect, "deskMeasured('card', card.offsetWidth, card.offsetHeight, fresh)", 'card')
  })
})
