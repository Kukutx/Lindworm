import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CARRIERS } from '../data/catalog'

// Draws panels from a fresh import of the component tree: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// The timeline reads the world and its bay history, so each test loads its own, in English.
async function fresh() {
  vi.resetModules()
  await import('../../../testing/warehouse')
  const { world } = await import('../sim/world')
  const { primeWorld } = await import('../sim/simulation')
  const history = await import('../sim/history')
  const { setLang } = await import('../../../i18n')
  const { barsFor } = await import('./timeline')
  const { DockTimeline, VisitDetails } = await import('./DockTimeline')
  setLang('en')
  primeWorld()
  history.seedHistory()
  return { world, history, barsFor, DockTimeline, VisitDetails }
}

// Every source file as text, for the check on effects below.
const sources = import.meta.glob<string>(['../../../**/*.{ts,tsx}', '!../../../**/*.test.ts'], { query: '?raw', import: 'default', eager: true })

describe('effects that scroll', () => {
  it('do not hand a scroll call\'s answer to React as their clean-up', () => {
    // Chrome's scrollIntoView, scrollTo and scrollBy return a promise; an arrow effect without braces returns it, React
    // calls it on unmount, and the whole interface goes down ("l is not a function", found closing a visit's details).
    const returning = /use(Layout)?Effect\(\(\) =>\s*[^{\s][^\n]*\.scroll(IntoView|To|By)\(/
    expect(Object.entries(sources).filter(([, code]) => returning.test(code)).map(([file]) => file)).toEqual([])
  })
})

describe("a timeline's bars", () => {
  it('run from start to end, and one the chart cuts runs off its edge at least 16 px wide, short of the bar beside it', async () => {
    const { barPlace, BAR_LEAST, CUT_GAP, CUT_LEAST } = await import('./timeline')
    // The bay's name ends 4 px before the chart: a cut bar's middle is then 12 px from it, the radius WCAG 2.5.8 asks,
    // and as far from the next bar, which it stops short of by a gap as wide as the name's.
    expect(CUT_LEAST / 2 + 4).toBeGreaterThanOrEqual(12)
    expect(CUT_LEAST / 2 + CUT_GAP).toBeGreaterThanOrEqual(12)
    expect(BAR_LEAST).toBe(3)
    const visit = (from: number, to: number) => ({ from, to })
    // Inside the 100 minutes from 0: as long as it is, at least 3 px.
    expect(barPlace(visit(10, 30), [], 0, 100)).toEqual({ style: { left: '10%', width: '20%', minWidth: 3 }, cut: null })
    // Its last minute in view: drawn from the left edge, square there.
    expect(barPlace(visit(-20, 1), [], 0, 100)).toEqual({ style: { left: '0%', width: '1%', minWidth: '16px' }, cut: 'left' })
    // The next visit on its bay 3 minutes in, another later: no further than 4 px short of the nearer, and never
    // narrower than any bar.
    const left = visit(-20, 1)
    expect(barPlace(left, [left, visit(3, 20), visit(30, 50)], 0, 100).style.minWidth).toBe('clamp(3px, calc(3% - 4px), 16px)')
    expect(barPlace(left, [visit(30, 50), visit(3, 20), left], 0, 100).style.minWidth).toBe('clamp(3px, calc(3% - 4px), 16px)')
    // Its first minute in view at the right edge: drawn back from that edge, short of the bar that ends last before it.
    const right = visit(99, 120)
    expect(barPlace(right, [visit(40, 60), visit(70, 96), right], 0, 100)).toEqual({ style: { right: 0, width: '1%', minWidth: 'clamp(3px, calc(4% - 4px), 16px)' }, cut: 'right' })
    expect(barPlace(right, [right, visit(70, 96), visit(40, 60)], 0, 100).style.minWidth).toBe('clamp(3px, calc(4% - 4px), 16px)')
    // Across the whole chart, or within it: no edge cuts it.
    expect(barPlace(visit(-5, 105), [], 0, 100).cut).toBeNull()
    expect(barPlace(visit(0, 100), [], 0, 100).cut).toBeNull()
  })
})

/** CIE76 colour difference between two `#rrggbb` colours, in CIELAB (D65). */
function distance(a: string, b: string) {
  const lab = (hex: string) => {
    const n = Number.parseInt(hex.slice(1, 7), 16)
    const [r, g, bl] = [16, 8, 0].map((shift) => {
      const v = ((n >> shift) & 255) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
    const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * bl, (0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883].map(f)
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

describe("a timeline's colours", () => {
  it('show the carrier on the dark theme too: each bar stands out from the panel, its id reads, and visits that are over stay apart from it', async () => {
    const { world, DockTimeline } = await fresh()
    const { useStore } = await import('../../../store/useStore')
    const { DARK_GLASS_LIGHTEST, contrast, mix, textOn } = await import('../../../components/ui/contrast')
    // The panel's colour and a visit that is over, as the stylesheet has them (contrast.test holds these to it).
    const card = { light: '#ffffff', dark: '#1a2236' }
    const past = (fill: string, theme: 'light' | 'dark') => mix(fill, card[theme], 0.34)
    // Every bay of every site, so each carrier's visits are among them.
    const draw = (theme: 'light' | 'dark') => {
      // As the store is read when drawn on a server: its first state.
      Object.assign(useStore.getInitialState(), { theme })
      const html = renderToStaticMarkup(createElement(DockTimeline, { docks: world.docks }))
      return [...html.matchAll(/aria-label="[^"·]+ · ([^"·]+) ·[^"]*"[^>]*><span class="timeline-bar ([^"]*)" style="--bar:(#[0-9a-f]{6})(?:;color:(#[0-9a-f]{6}))?"/g)].map(
        ([, carrier, cls, fill, text]) => ({ carrier, kind: cls.includes('--past') ? 'past' : cls.includes('--booked') ? 'booked' : 'now', fill, text }),
      )
    }
    const light = draw('light')
    const dark = draw('dark')
    expect(dark.length).toBe(light.length)
    expect(new Set(dark.map((b) => b.carrier))).toEqual(new Set(Object.values(CARRIERS).map((c) => c.name)))
    // The light theme draws each carrier's own colour, as before.
    for (const b of light) expect(b.fill, b.carrier).toBe(Object.values(CARRIERS).find((c) => c.name === b.carrier)!.color)
    // The lightest a visit that is over stands out from the panel on the light theme, which reads.
    const leastLight = Math.min(...light.filter((b) => b.kind === 'past').map((b) => contrast(past(b.fill, 'light'), card.light)))
    for (const b of dark) {
      // A shape that means something stands out at 3:1 (WCAG 1.4.11), on the opaque panel and on the glass one over white.
      expect(contrast(b.fill, card.dark), `${b.carrier} on the dark panel`).toBeGreaterThanOrEqual(3)
      expect(contrast(b.fill, DARK_GLASS_LIGHTEST), `${b.carrier} on the glass panel over white`).toBeGreaterThanOrEqual(3)
      if (b.kind === 'past') {
        // Washed out, it is still apart from the panel, as on the light theme; Bluepeak's was 1.08:1. Checked on the
        // opaque panel only: the wash is mixed into the card's colour (`.timeline-bar--past`), so where the glass panel
        // shows white behind it, it is fainter (1.2 to 1.3:1). Its id, in the secondary text, reads on it (contrast.test).
        expect(contrast(past(b.fill, 'dark'), card.dark), `${b.carrier}, past`).toBeGreaterThanOrEqual(leastLight)
        expect(b.text).toBeUndefined()
      } else expect(b.text, b.carrier).toBe(textOn(b.fill))
    }
    // No two carriers alike, washed out or not: at least as far apart (CIE76) as the light theme's closest two, the
    // washed-out WareTrack and Bluepeak (13.4), less a little.
    const fill = (name: string) => dark.find((b) => b.carrier === name)!.fill
    const names = Object.values(CARRIERS).map((c) => c.name)
    for (const a of names)
      for (const b of names.filter((n) => n > a)) {
        expect(distance(fill(a), fill(b)), `${a} and ${b}`).toBeGreaterThan(10)
        expect(distance(past(fill(a), 'dark'), past(fill(b), 'dark')), `${a} and ${b}, past`).toBeGreaterThan(10)
      }
  })

  it("works in a deployment's own carriers, though they are registered after the timeline is loaded, and dots each in its bars' colour", async () => {
    // As main.tsx: the app, and with it the timeline, is loaded before setUp() registers the config file's carriers,
    // and an extension may add or change one later still.
    const { world, DockTimeline } = await fresh()
    const { CARRIERS: carriers, registerCarrier } = await import('../data/catalog')
    const { useStore } = await import('../../../store/useStore')
    const { darkBar, difference, dotStyle } = await import('../../../components/ui/contrast')
    Object.assign(useStore.getInitialState(), { theme: 'dark' })
    const fills = () => {
      const html = renderToStaticMarkup(createElement(DockTimeline, { docks: world.docks }))
      return new Map([...html.matchAll(/aria-label="[^"·]+ · ([^"·]+) ·[^"]*"[^>]*><span class="timeline-bar [^"]*" style="--bar:(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
    }
    // A grey and a black: each lightened on its own, all but alike (0.8 apart).
    registerCarrier('nordline', { name: 'Grey Freight', color: '#555555' })
    registerCarrier('cargoviva', { name: 'Black Line', color: '#000000' })
    expect(difference(darkBar('#555555'), darkBar('#000000'))).toBeLessThan(3)
    const before = fills()
    expect([...before.keys()]).toEqual(expect.arrayContaining(['Grey Freight', 'Black Line']))
    expect(difference(before.get('Grey Freight')!, before.get('Black Line')!)).toBeGreaterThanOrEqual(12)
    // Changed later: a navy as dark as the black, kept apart from it and from the grey.
    registerCarrier('bluepeak', { name: 'Navy Haul', color: '#0a1028' })
    const after = fills()
    for (const other of ['Grey Freight', 'Black Line']) expect(difference(after.get('Navy Haul')!, after.get(other)!), other).toBeGreaterThanOrEqual(10)
    // A list's dot is drawn in the colour of its carrier's bars.
    for (const [id, name] of [['nordline', 'Grey Freight'], ['cargoviva', 'Black Line'], ['bluepeak', 'Navy Haul'], ['waretrack', 'WareTrack']] as const)
      expect((dotStyle(carriers[id].color) as Record<string, string>)['--dot-dark'], name).toBe(after.get(name))
  })
})

describe("a timeline's visits", () => {
  it('keeps the details open only while their visit is drawn, as a visit that is over', async () => {
    const { visitDrawn } = await import('./timeline')
    type Row = Parameters<typeof visitDrawn>[1][number]
    const bar = (key: string, kind: string) => ({ key, kind }) as unknown as Row[number]
    expect(visitDrawn(null, [[bar('a', 'past')]])).toBe(false)
    expect(visitDrawn('a', [[bar('a', 'past')]])).toBe(true)
    expect(visitDrawn('b', [[bar('a', 'past')], [bar('b', 'past')]])).toBe(true)
    // Aged out of the window, or its site no longer listed: no row draws it.
    expect(visitDrawn('a', [[], [bar('b', 'past')]])).toBe(false)
    // The same key as a bar that is not a visit that is over.
    expect(visitDrawn('a', [[bar('a', 'live')]])).toBe(false)
  })

  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('opens the details of a visit that is over from its bar, and a truck still on its way or on the bay itself', () => {
    const { world, DockTimeline } = ctx
    const docks = world.docks.filter((d) => d.siteId === world.docks[0].siteId)
    const html = renderToStaticMarkup(createElement(DockTimeline, { docks }))
    const bars = [...html.matchAll(/<button[^>]*aria-label="TRK-[^"]*"[^>]*>/g)].map((m) => m[0])
    const past = bars.filter((b) => b.includes('timeline-bar--past') || /aria-expanded/.test(b))
    // A button a finger or the keyboard reaches, saying it opens something; the others select their truck.
    expect(past.length).toBeGreaterThan(0)
    for (const bar of past) expect(bar).toContain('aria-expanded="false"')
    expect(bars.some((b) => !b.includes('aria-expanded'))).toBe(true)
    // Nothing is open until a bar is pressed.
    expect(html).not.toContain('Show truck')
  })

  it("puts a visit's details right after its bar for the keyboard, before the row's later bars", async () => {
    // The open visit is the timeline's own state: drawn on the server, it is handed to it through useState.
    let open = ''
    vi.doMock('react', async (importOriginal) => {
      const react = await importOriginal<typeof import('react')>()
      return { ...react, useState: <T,>() => [open as T, () => {}] as const }
    })
    try {
      const { world, barsFor, DockTimeline } = await fresh()
      const docks = world.docks.filter((d) => d.siteId === world.docks[0].siteId)
      // A visit that is over with a later bar on its row, inside the chart's window (70 minutes back, 30 ahead).
      let later = ''
      for (const dock of docks) {
        const row = barsFor(dock, world.clock).filter((b) => b.to > world.clock - 70 && b.from < world.clock + 30)
        const i = row.findIndex((b, j) => b.kind === 'past' && j < row.length - 1)
        if (i >= 0 && !open) [open, later] = [row[i].key, row[i + 1].title]
      }
      expect(open).not.toBe('')
      const html = renderToStaticMarkup(createElement(DockTimeline, { docks }))
      const bar = html.indexOf('aria-expanded="true"')
      const details = html.indexOf('role="group"')
      expect(bar).toBeGreaterThan(0)
      expect(details).toBeGreaterThan(bar)
      expect(html.indexOf(`aria-label="${later}"`)).toBeGreaterThan(details)
      // Between the bar and its details, nothing the keyboard stops at.
      expect(html.slice(bar, details).match(/<button/g)).toBeNull()
    } finally {
      vi.doUnmock('react')
      vi.resetModules()
      await import('../../../testing/warehouse')
    }
  })

  it('keeps every bar where it was in the page as a visit\'s details open, so a focused bar keeps the focus', async () => {
    // A bar that moved to another parent would be a new element, and the focus on it would go to the page.
    let open = ''
    vi.doMock('react', async (importOriginal) => {
      const react = await importOriginal<typeof import('react')>()
      return { ...react, useState: <T,>() => [open as T, () => {}] as const }
    })
    try {
      const { world, barsFor, DockTimeline } = await fresh()
      const docks = world.docks.filter((d) => d.siteId === world.docks[0].siteId)
      const draw = () => renderToStaticMarkup(createElement(DockTimeline, { docks }))
      const closed = draw()
      // Every visit that is over with a later bar on its row, the last row's too.
      const keys = docks.flatMap((dock) => {
        const row = barsFor(dock, world.clock).filter((b) => b.to > world.clock - 70 && b.from < world.clock + 30)
        return row.filter((b, j) => b.kind === 'past' && j < row.length - 1).map((b) => b.key)
      })
      expect(keys.length).toBeGreaterThan(1)
      for (const key of keys) {
        open = key
        const opened = draw()
        expect(opened).toContain('role="group"')
        // Without the details and the open bar's own marks (expanded, its ring), the page is the same as closed.
        const same = opened
          .replace(/<div[^>]*role="group"[^>]*>[\s\S]*?<\/div>/, '')
          .replace(/aria-expanded="true" aria-controls="[^"]*"/, 'aria-expanded="false"')
          .replace(' ring-2 ring-brand ring-offset-1 ring-offset-card', '')
        // The last row draws its line while its details are open under it.
        expect(same.replace(/ (border-b-0|bottom-0|bottom-\[1px\])/g, '')).toBe(closed.replace(/ (border-b-0|bottom-0|bottom-\[1px\])/g, ''))
      }
    } finally {
      vi.doUnmock('react')
      vi.resetModules()
      await import('../../../testing/warehouse')
    }
  })

  it('draws a visit the left edge cuts to its last minute as a bar running off the edge, wide enough to see and to focus', () => {
    const { world, history, DockTimeline } = ctx
    const docks = world.docks.filter((d) => d.siteId === world.docks[0].siteId)
    const dock = docks[0]
    const visits = history.visitsOf(dock.id) as import('../sim/history').Visit[]
    // Over a minute after the chart's start (70 minutes back), with nothing else on the bay for a while after it.
    const t0 = world.clock - 70
    visits.splice(0, visits.length, { truckId: 'TRK-0901', carrier: 'bluepeak', flow: 'inbound', start: t0 - 20, end: t0 + 1, pallets: 4, total: 4 })
    const html = renderToStaticMarkup(createElement(DockTimeline, { docks }))
    const bar = html.match(/<button[^>]*aria-label="TRK-0901 ·[^"]*"[^>]*>/)![0]
    // Square where it runs off the chart, at least 16 px wide, still a button for the keyboard and a finger.
    expect(bar).toMatch(/class="[^"]*rounded-\[4px\][^"]*rounded-l-none phone:rounded-l-none/)
    expect(bar).toMatch(/style="left:0%;width:1%;min-width:16px"/)
    expect(bar).toContain('data-cut="left"')
    expect(bar).not.toContain('tabindex')
  })

  it("says who was on the bay, when and how far the work got, and offers the truck while it is still about", () => {
    const { world, history, barsFor, VisitDetails } = ctx
    const dock = world.docks.find((d) => history.visitsOf(d.id).some((v) => v.end !== null))!
    const bar = barsFor(dock, world.clock).find((b) => b.kind === 'past')!
    const visit = history.visitsOf(dock.id).find((v) => v.truckId === bar.label && v.start === bar.from)!
    const html = () => renderToStaticMarkup(createElement(VisitDetails, { id: 'v', dock, bar, onClose: () => {}, onKeyDown: () => {} }))
    const draw = () => html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const text = draw()
    // The carrier's dot, with its colour for the dark theme (dotStyle), on the popover's colour it is worked out for.
    expect(html()).toMatch(new RegExp(`<span class="carrier-dot [^"]*" style="--dot:${bar.color};--dot-dark:#[0-9a-f]{6}"`))
    expect(html()).toMatch(/^<div [^>]*class="[^"]* bg-\(--pop\) /)
    expect(text).toContain(`${visit.truckId} · `)
    expect(text).toMatch(new RegExp(`\\d\\d:\\d\\d–\\d\\d:\\d\\d · ${visit.pallets}/${visit.total} pallets (un)?loaded`))
    expect(html()).toContain('aria-label="Close"')
    // Long gone: nothing to open but the bay, which its row names already.
    expect(world.trucks.some((t) => t.id === visit.truckId)).toBe(false)
    expect(text).not.toContain('Show truck')
    world.trucks.push({ ...world.trucks[0], id: visit.truckId })
    expect(draw()).toContain('Show truck')
  })
})
