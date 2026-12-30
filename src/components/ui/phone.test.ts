import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// Drawn as on a phone: the layout's media query matches, and nothing else does; on its side (`side`), the side sheet's too.
async function phone(side = false) {
  vi.resetModules()
  await import('../../testing/warehouse')
  const { SIDE_QUERY, phoneQuery } = await import('../../app/layout')
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === phoneQuery() || (side && q === SIDE_QUERY), addEventListener() {}, removeEventListener() {} }))
  const { world } = await import('../../domains/warehouse/sim/world')
  const { primeWorld } = await import('../../domains/warehouse/sim/simulation')
  const { useStore } = await import('../../store/useStore')
  const { config, resolveConfig } = await import('../../app/config')
  primeWorld()
  const draw = <P extends object>(component: FunctionComponent<P>, props?: P) => renderToStaticMarkup(createElement(component as FunctionComponent<object>, props ?? {}))
  // Drawing on the server reads the store's initial state, so that is the state these draws see.
  const show = (state: object) => Object.assign(useStore.getInitialState(), state)
  const ui = (search: string) => Object.assign(config, resolveConfig({}, {}, search))
  return { world, useStore, draw, show, ui }
}

describe('on a phone', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('the top bar keeps the mark, the site, search, the bell and More, and leaves the rest to the menu', async () => {
    const { draw, world } = await phone()
    const { TopBar } = await import('./TopBar')
    const html = draw(TopBar)
    expect(html).toContain('aria-label="More"')
    expect(html).toContain('aria-label="Search"')
    expect(html).toContain('aria-label="Notifications · ')
    // The site chooser is named by what it shows, after what it is for, so the words on it reach it by voice (WCAG 2.5.3).
    const chooser = html.match(/<button[^>]*aria-controls="site-menu"[^>]*>([\s\S]*?)<\/button>/)!
    expect(chooser[0]).not.toMatch(/<button[^>]*aria-label=/)
    const { siteLine, siteStats } = await import('../../domains/warehouse/sim/view')
    const stats = siteStats('WH-01')
    const name = chooser[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    expect(name).toBe(`Choose site · WH-01 ${world.sites['WH-01'].name} ${siteLine(stats.pct, stats.docked)}`)
    // The brand is the mark alone, still named for a screen reader.
    expect(html).toContain('<span class="sr-only">Lindworm</span>')
    // What the menu holds is not in the bar itself.
    expect(html).not.toContain('>Demo<')
    expect(html).not.toContain('aria-label="Language"')
    expect(html).not.toContain('Alex Chen')
  })

  it('the More menu holds who is signed in, the clock with pause and speed, theme, language and the tour', async () => {
    const { draw } = await phone()
    const { MenuItems } = await import('./MoreMenu')
    const html = draw(MenuItems, { onDone: () => {} })
    for (const part of ['Alex Chen', 'Operations Manager', '>Demo<', 'aria-label="Simulation speed"', 'aria-label="Pause"', '2×', '4×', '>Theme<', 'Light', 'Dark', '>Language<', '>EN<', '>中<', 'Tour every site']) {
      expect(html).toContain(part)
    }
  })

  it('the sheet opens on the operations lists, with the site and the shipment a tab and a scroll away', async () => {
    const { draw, show } = await phone()
    const { PhoneSheet } = await import('./PhoneSheet')
    show({ tab: 'docks', selection: null })
    const html = draw(PhoneSheet)
    expect(html).toContain('role="tablist"')
    for (const tab of ['>Site<', '>Docks<', '>Forklifts<', '>Trucks<', '>Timeline<']) expect(html).toContain(tab)
    expect(html).toMatch(/aria-selected="true"[^>]*>Docks</)
    // One stop for Tab, the shown tab; the arrow keys reach the others. The list says which tab it is.
    expect(html.match(/id="sheet-tab-\w+" role="tab"[^>]*tabindex="0"/g)).toEqual([expect.stringContaining('id="sheet-tab-docks"')])
    expect(html).toContain('id="sheet-panel" tabindex="-1" class="outline-none" role="tabpanel" aria-labelledby="sheet-tab-docks"')
    expect(html).toContain('>Bay 1<')
    expect(html).toContain('Shipment Tracking')
    // The tracker's truck is one tap away.
    expect(html).toContain('To: ')
    // Collapsed to its tabs until asked.
    expect(html).toContain('translateY(calc(100% - 88px))')
    show({ sheet: true })
    expect(draw(PhoneSheet)).toContain('translateY(0)')
  })

  it('the sheet shows a selection’s details in place of the tabs, with its shipment, and a way to close it', async () => {
    const { draw, show, world } = await phone()
    const { PhoneSheet } = await import('./PhoneSheet')
    const truck = world.trucks.find((t) => t.phase === 'working')!
    show({ selection: { kind: 'truck', id: truck.id } })
    const html = draw(PhoneSheet)
    expect(html).not.toContain('role="tablist"')
    expect(html).not.toContain('role="tabpanel"')
    expect(html).toContain(`>${truck.id}<`)
    expect(html).toContain('aria-label="Close"')
    expect(html).toContain(`#${truck.shipmentId}`)
    // Its shipment is the open truck's own: no second card to open it.
    expect(html).not.toContain('To: ')
  })

  it('in a compact view the sheet holds only the details, which head it', async () => {
    const { draw, show, ui, world } = await phone()
    const { PhoneSheet } = await import('./PhoneSheet')
    ui('?ui=compact')
    show({ selection: null })
    const html = draw(PhoneSheet)
    expect(html).not.toContain('role="tablist"')
    expect(html).not.toContain('Shipment Tracking')
    expect(html).toContain(world.sites['WH-01'].name)
    expect(html).toContain('Step inside')
  })

  it('inside a building, the way back out sits above the sheet with the site named', async () => {
    const { draw, show, world } = await phone()
    const { InsideBanner } = await import('./InsideBanner')
    show({ inside: 'WH-01', sheet: false })
    const html = draw(InsideBanner)
    expect(html).toContain('Back to the yard')
    expect(html).toContain('>Inside<')
    expect(html).toContain(`>${world.sites['WH-01'].name}<`)
    expect(html).toContain('bottom:98px')
    // The site's card in the sheet does not offer it a second time; outside, it offers the way in.
    const { SiteDetail } = await import('../../domains/warehouse/panels/details')
    const card = draw(SiteDetail, { id: 'WH-01' as const })
    expect(card).toContain(`>${world.sites['WH-01'].name}<`)
    expect(card).not.toContain('Back to the yard')
    show({ inside: null })
    expect(draw(SiteDetail, { id: 'WH-01' as const })).toContain('Step inside')
  })

  it('on its side, the sheet stands at the right beside the map, with the KPI strip, the camera controls and the way out left of it', async () => {
    const { draw, show } = await phone(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    const { KpiCards } = await import('./KpiCards')
    const { InsideBanner } = await import('./InsideBanner')
    const { CameraControls } = await import('./CameraControls')
    show({ tab: 'docks', selection: null, sheet: false, inside: 'WH-01' })
    const sheet = draw(PhoneSheet)
    // From 8 px under the top bar to the foot, 8 px in from the right, 44 % of the screen wide within 300 to 400 px.
    expect(sheet).toContain('data-side="true"')
    expect(sheet).toContain('top:64px;right:8px;left:auto;bottom:0;width:clamp(300px, 44%, 400px);max-width:none;height:auto')
    // Collapsed to a middle height, under the camera controls' column (146 px) and a 10 px gap, though never below the
    // peek at its foot, the head of what it holds in view under its handle and tabs: opened and closed the same ways.
    expect(sheet).toContain('translateY(min(156px, calc(100% - 88px)))')
    expect(sheet).toContain('aria-expanded="false"')
    expect(sheet).toContain('role="tablist"')
    expect(sheet).toMatch(/id="sheet-body"[^>]*class="(?![^"]*invisible)[^"]*touch-none overflow-hidden/)
    // Collapsed, the camera controls stand over it at the outer edge, level with the KPI strip.
    expect(draw(CameraControls)).toContain('top:64px;right:8px')
    show({ sheet: true })
    expect(draw(PhoneSheet)).toContain('translateY(0)')
    // The KPI strip over the map left of the sheet and the controls' lane beside it (48 px and 8 apart), no wider than
    // over a wide bottom sheet; the controls in their column 10 px left of the sheet, level with the strip; the way
    // out at the foot, 8 px in, and 8 px short of the controls' lane.
    expect(draw(KpiCards)).toContain('style="right:calc(clamp(300px, 44%, 400px) + 74px);margin-inline:0;max-width:624px"')
    // Its labels on one line, short on a narrow card (the owner's 675 x 312 at 125 %), so the strip stays low.
    const kpi = draw(KpiCards)
    for (const short of ['Stock', 'Docked', 'On time']) expect(kpi).toContain(`class="hidden @max-[90px]:inline">${short}</span>`)
    expect(kpi.match(/<span class="block [^"]*phone:leading-\[1\.2\] truncate">/g)).toHaveLength(3)
    expect(draw(CameraControls)).toContain('top:64px;right:calc(clamp(300px, 44%, 400px) + 18px)')
    expect(draw(InsideBanner)).toContain('left:8px;bottom:8px;max-width:calc(100% - calc(clamp(300px, 44%, 400px) + 82px))')
  })

  it('upright, the sheet stays at the foot, and nothing stands beside it as on its side', async () => {
    const { draw, show } = await phone()
    const { PhoneSheet } = await import('./PhoneSheet')
    const { KpiCards } = await import('./KpiCards')
    const { CameraControls } = await import('./CameraControls')
    show({ tab: 'docks', selection: null, sheet: false, inside: 'WH-01' })
    const sheet = draw(PhoneSheet)
    expect(sheet).not.toContain('data-side')
    expect(sheet).toMatch(/<section[^>]*style="height:calc\([^"]*\);transform:translateY\(calc\(100% - 88px\)\)"/)
    // Collapsed under its tabs, nothing of what it holds half shows.
    expect(sheet).toMatch(/id="sheet-body"[^>]*class="[^"]*invisible/)
    expect(draw(KpiCards)).not.toContain('clamp(')
    expect(draw(KpiCards)).not.toContain('>Stock<')
    expect(draw(KpiCards)).toContain('class="hidden @max-[90px]:inline">On time</span>')
    expect(draw(CameraControls)).toMatch(/<div class="card[^"]*" style="bottom:98px;/)
    // The lists keep their columns: the chip, then the figure in its own.
    show({ tab: 'docks', selection: null, sheet: true, inside: null })
    const docks = draw(PhoneSheet)
    expect(docks).not.toContain('flex min-w-[70px] shrink-0 flex-col')
    expect(docks).toContain('phone:w-[50px]')
    expect(docks).toContain('rounded-full @max-[360px]:hidden')
  })

  it('on its side, the lists stand each figure under its chip, so a truck keeps its whole id, its dot and where it is', async () => {
    const { draw, show } = await phone(true)
    const { PhoneSheet } = await import('./PhoneSheet')
    const rows = (tab: string, overview = false) => {
      show({ tab, selection: null, sheet: true, inside: null, overview })
      return draw(PhoneSheet).match(/<button data-pick="[^"]*"[\s\S]*?<\/button>/g) ?? []
    }
    for (const [tab, overview] of [['docks', false], ['forklifts', false], ['trucks', false], ['docks', true], ['trucks', true]] as const) {
      const list = rows(tab, overview)
      expect(list.length).toBeGreaterThan(0)
      for (const row of list) {
        // The chip and, under it, the figure in a column at least 70 px wide; no column of its own for the figure.
        expect(row).toMatch(/<span class="flex min-w-\[70px\] shrink-0 flex-col items-center gap-\[4px\]"><span class="[^"]*w-full !px-\[5px\][^"]*">/)
        expect(row).not.toContain('phone:w-[50px]')
        // The carrier's dot whatever the sheet's width.
        if (tab !== 'forklifts' && row.includes('carrier-dot')) expect(row).toContain('class="carrier-dot h-[6px] w-[6px] shrink-0 rounded-full"')
      }
    }
    // A bay's truck: its id whole, and its carrier's name after it on a line that drops it whole where it does not fit.
    const bay = rows('docks').find((row) => row.includes('TRK-'))!
    expect(bay).toMatch(/<span class="flex h-\[1lh\] min-w-0 flex-wrap overflow-hidden text-ink"><span class="whitespace-nowrap">TRK-\d+<\/span><span class="whitespace-nowrap"> · \w+/)
    // A forklift's work over up to two lines, so the truck's id in it is not cut.
    for (const row of rows('forklifts')) expect(row).toContain('<span class="line-clamp-2 leading-[1.25] whitespace-normal text-ink">')
    expect(rows('forklifts').join('')).toMatch(/<span class="whitespace-nowrap">TRK-\d+<\/span>/)
    // Work under way: a short bar and "2/6", the whole figure still read out.
    const working = rows('docks').find((row) => row.includes('w-[28px]'))!
    expect(working).toMatch(/<span aria-hidden="true">\d+\/\d+<\/span><span class="sr-only">\d+\/\d+ pallets<\/span>/)
    // The network's five tabs fit a 300 px sheet.
    show({ tab: 'docks', selection: null, sheet: true, overview: true })
    expect(draw(PhoneSheet)).toContain('@max-[380px]/sheet:px-[6px] @max-[320px]/sheet:px-[5px]')
  })

  it('on its side, collapsed, stands the camera controls over the sheet only where that leaves it its peek under them', async () => {
    // The room PhoneControls measures runs from 64 px down to 8 above the foot: the column (146), its 10 px gap and the
    // 88 px peek need 236 of it.
    for (const [room, outer] of [
      [236, true],
      [235, false],
    ] as const) {
      const { draw, show } = await phone(true)
      vi.doMock('../../hooks/useHeight', async (actual) => ({ ...(await actual<typeof import('../../hooks/useHeight')>()), useHeight: () => room }))
      const { CameraControls } = await import('./CameraControls')
      show({ tab: 'docks', selection: null, sheet: false, inside: null })
      expect(draw(CameraControls), `${room} px`).toContain(outer ? 'top:64px;right:8px' : 'top:64px;right:calc(clamp(300px, 44%, 400px) + 18px)')
      vi.doUnmock('../../hooks/useHeight')
    }
  })

  it('on its side, nothing makes way for the open sheet, even on a screen short enough that upright the KPI strip and the camera controls would', async () => {
    for (const side of [true, false]) {
      await phone(side)
      const { CONTROLS_QUERY, SIDE_QUERY, STRIP_QUERY, phoneQuery } = await import('../../app/layout')
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: [phoneQuery(), STRIP_QUERY, CONTROLS_QUERY].includes(q) || (side && q === SIDE_QUERY), addEventListener() {}, removeEventListener() {} }))
      const { useStore } = await import('../../store/useStore')
      Object.assign(useStore.getInitialState(), { tab: 'docks', selection: null, sheet: true, inside: null })
      const { KpiCards } = await import('./KpiCards')
      const { CameraControls } = await import('./CameraControls')
      const draw = (c: () => unknown) => renderToStaticMarkup(createElement(c as FunctionComponent))
      const strip = draw(KpiCards).match(/<div data-kpi="true"[^>]*>/)![0]
      const controls = draw(CameraControls).match(/<div[^>]*class="card[^"]*"[^>]*>/)![0]
      expect(strip.includes('invisible'), `KPI strip${side ? ' on its side' : ''}`).toBe(!side)
      expect(controls.includes('invisible'), `camera controls${side ? ' on its side' : ''}`).toBe(!side)
    }
  })

  it('on its side, toasts and the top bar\'s menus stand over the map as the KPI strip does, not centred over a sheet at the foot', async () => {
    const { draw, show } = await phone(true)
    const { Toasts } = await import('./Toasts')
    const { TopBar } = await import('./TopBar')
    show({ tab: 'docks', selection: null, sheet: false, inside: null })
    // Centred over the room the strip spans (8 px in from the left, 74 px left of the sheet), 8 px either side.
    expect(draw(Toasts)).toContain('style="right:calc(clamp(300px, 44%, 400px) + 66px)"')
    // The bar's row spans the screen, so its menus start 8 px in, as the strip does.
    const row = draw(TopBar).match(/<header[^>]*><div class="([^"]*)"/)![1].split(' ')
    expect(row).toEqual(expect.arrayContaining(['relative', 'mx-auto', 'flex']))
    expect(row.some((c) => c.includes('max-w-'))).toBe(false)
    // Upright, both as they were: across the screen, and the row centred over a wide sheet.
    const upright = await phone()
    expect(upright.draw((await import('./Toasts')).Toasts)).not.toContain('style=')
    expect(upright.draw((await import('./TopBar')).TopBar)).toMatch(/<header[^>]*><div class="[^"]*@min-\[736px\]:max-w-\[640px\]/)
  })

  it('the network card asks for a tap on a touch screen and a click with a mouse', async () => {
    const { draw } = await phone()
    const { NetworkDetail } = await import('../../domains/warehouse/panels/details')
    expect(draw(NetworkDetail)).toContain('Northern New Jersey · click a site to open it')
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }))
    expect(draw(NetworkDetail)).toContain('Northern New Jersey · tap a site to open it')
  })
})
