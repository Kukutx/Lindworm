import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CARRIERS } from '../../data/catalog'
import { DARK_GLASS, DARK_GLASS_LIGHTEST, DARK_INK, DARK_SURFACES, DARK_TEXT, LIGHT_TEXT, contrast, darkBar, dotStyle, mix, standOut, textOn } from './contrast'

// The colour tokens of both themes, read from the stylesheet itself. From disk: an import would hand the file to the CSS pipeline, which tests leave out.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const css = fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]))
const light = tokens(css.slice(css.indexOf('@theme'), css.indexOf(':root {')))
const dark = { ...light, ...tokens(css.slice(css.indexOf(":root[data-theme='dark']"))) }
const themes = { light, dark }
/** The dark theme's glass (`--glass`), as the stylesheet has it: its colour and its alpha. */
const glassRule = /--glass: rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(css.slice(css.indexOf(":root[data-theme='dark'] {")))!
const darkGlass = { color: `#${glassRule.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`, alpha: Number(glassRule[4]) }
/** The share of a carrier's colour in a visit that is over (`.timeline-bar--past`), washed into the card. */
const pastShare = Number(/\.timeline-bar--past \{\s*background: color-mix\(in srgb, var\(--bar\) (\d+)%, var\(--color-card\)\)/.exec(css)![1]) / 100

const AA = 4.5

describe('text contrast (WCAG AA, 4.5:1)', () => {
  it.each(Object.entries(themes))('holds for the %s theme’s text on the surfaces it sits on', (_, c) => {
    const pairs: [string, string, string][] = [
      ['mute', 'card', 'sub-labels on cards'],
      ['mute', 'tile', 'tile labels'],
      ['mute', 'seg', 'inactive counts'],
      ['ink-2', 'card', 'secondary text'],
      ['brand-ink', 'card', 'eyebrows and links'],
      ['brand-ink', 'raised', 'the active segment'],
      ['brand-ink', 'brand-50', 'selected rows'],
      ['brand-ink', 'brand-100', 'blue chips'],
      ['ok-ink', 'ok-bg', 'green chips'],
      ['warn-ink', 'warn-bg', 'amber chips'],
      ['bad-ink', 'bad-bg', 'red chips'],
      ['warn-ink', 'card', 'warning labels'],
    ]
    for (const [text, surface, what] of pairs) expect(contrast(c[text], c[surface]), `${text} on ${surface} (${what})`).toBeGreaterThanOrEqual(AA)
    expect(contrast(LIGHT_TEXT, c.brand), 'white on the brand colour ("Step inside", primary buttons)').toBeGreaterThanOrEqual(AA)
    expect(contrast(LIGHT_TEXT, c['brand-600']), 'white on a brand button under the pointer').toBeGreaterThanOrEqual(AA)
    expect(contrast(LIGHT_TEXT, c['bad-strong']), 'white on the bell’s red count').toBeGreaterThanOrEqual(AA)
  })

  it.each(Object.entries(themes))('holds for the dock timeline’s bars in the %s theme', (theme, c) => {
    for (const carrier of Object.values(CARRIERS)) {
      // On now and booked visits the id sits on the carrier's colour, the dark theme's lightened (darkBar).
      const fill = theme === 'dark' ? darkBar(carrier.color) : carrier.color
      expect(contrast(textOn(fill), fill), carrier.name).toBeGreaterThanOrEqual(AA)
      // Past visits are the colour washed into the card, with the theme's secondary text.
      expect(contrast(c['ink-2'], mix(fill, c.card, pastShare)), `${carrier.name}, past`).toBeGreaterThanOrEqual(AA)
    }
  })

  it("draws every carrier's dot solid on the dark theme, lightened only as far as it takes to show on whatever it sits on (3:1, as for a shape)", () => {
    // What a dot sits on there: the card (a phone's sheet is --pop), a list's selected row, the row under the
    // pointer, and a visit's details; as the stylesheet has them, and the helper's own copies of them and the text.
    const darkBlock = css.slice(css.indexOf(":root[data-theme='dark'] {")).split('}')[0]
    const darkVar = Object.fromEntries([...darkBlock.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]))
    const under = ['--color-card', '--color-brand-50', '--color-hover', '--pop']
    expect(Object.keys(DARK_SURFACES).sort()).toEqual([...under].sort())
    for (const [name, hex] of Object.entries({ ...DARK_SURFACES, '--color-ink': DARK_INK })) expect(hex, name).toBe(darkVar[name])
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]
    expect(rule('.carrier-dot')).toMatch(/background: var\(--dot\);/)
    expect(rule(":root[data-theme='dark'] .carrier-dot")).toMatch(/background: var\(--dot-dark, var\(--dot\)\);/)
    // No rim: one drawn outside the dot is cut off where a list clips its row's text, and rings a dark dot like a hole.
    expect(css).not.toMatch(/\.carrier-dot \{[^}]*box-shadow/)
    // …and the desktop's cards, which are glass: at their lightest over a white part of the scene, where a dot lightened
    // only for the opaque surfaces measured 2.87:1.
    expect(DARK_GLASS).toEqual(darkGlass)
    const glass = mix(darkGlass.color, '#ffffff', darkGlass.alpha)
    expect(DARK_GLASS_LIGHTEST).toBe(glass)
    const least = (c: string) => Math.min(contrast(c, glass), ...under.map((name) => contrast(c, darkVar[name])))
    for (const carrier of Object.values(CARRIERS)) {
      const style = dotStyle(carrier.color) as Record<string, string>
      // The light theme's dot is the carrier's colour.
      expect(style['--dot'], carrier.name).toBe(carrier.color)
      const lit = style['--dot-dark']
      for (const name of under) expect(contrast(lit, darkVar[name]), `${carrier.name} on ${name}`).toBeGreaterThanOrEqual(3)
      expect(contrast(lit, glass), `${carrier.name} on the glass card over white`).toBeGreaterThanOrEqual(3)
      // No lighter than it takes: a step of a hundredth less toward the text would not show on one of them.
      const step = Array.from({ length: 101 }, (_, i) => i).find((i) => mix(darkVar['--color-ink'], carrier.color, i / 100) === lit)!
      expect(step, carrier.name).toBeDefined()
      if (step > 0) expect(least(mix(darkVar['--color-ink'], carrier.color, (step - 1) / 100)), carrier.name).toBeLessThan(3)
    }
    // Teal and orange show as they are; Bluepeak's navy was all but lost on the card.
    expect((dotStyle(CARRIERS.nordline.color) as Record<string, string>)['--dot-dark']).toBe(CARRIERS.nordline.color)
    expect((dotStyle(CARRIERS.cargoviva.color) as Record<string, string>)['--dot-dark']).toBe(CARRIERS.cargoviva.color)
    expect(contrast(CARRIERS.bluepeak.color, dark.card)).toBeLessThan(1.5)
    // A deployment's own carrier is lightened the same way, whatever its colour.
    expect(least((dotStyle('#000000') as Record<string, string>)['--dot-dark'])).toBeGreaterThanOrEqual(3)
    expect(least(standOut('#000000', [...Object.values(DARK_SURFACES), glass], DARK_INK))).toBeGreaterThanOrEqual(3)
  })

  it('writes the selected label over the scene in full white on the brand colour, as the buttons are', () => {
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]
    expect(rule('.world-pill--on')).toMatch(/background: var\(--color-brand\);[\s\S]*color: #fff;/)
    expect(rule('.world-pill--on b')).toContain('color: #fff;')
  })

  it('picks white on dark fills and dark text on light ones', () => {
    expect(textOn('#1d2f7c')).toBe(LIGHT_TEXT)
    expect(textOn('#f07a26')).toBe(DARK_TEXT)
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21)
    expect(contrast('#777777', '#777777')).toBe(1)
  })
})

describe("a site's code on the site's own colour", () => {
  it('is white or dark, whichever reads, in the network card, on the map and in the banner inside', async () => {
    vi.resetModules()
    const { primeWorld } = await import('../../sim/simulation')
    const { useStore } = await import('../../store/useStore')
    const { SITE_ORDER } = await import('../../data/sites')
    const { NetworkDetail } = await import('../warehouse/details')
    const { SitePlate } = await import('../../scene/Overlays')
    const { InsideBanner } = await import('./InsideBanner')
    primeWorld()
    const draw = <P extends object>(component: FunctionComponent<P>, props?: P) => renderToStaticMarkup(createElement(component as FunctionComponent<object>, props ?? {}))
    // Each chip's fill and, where the markup gives one, its text colour; without one it is the white of its class.
    const chips = (html: string) => [...html.matchAll(/style="background:(#[0-9a-f]{6})(?:;color:(#[0-9a-f]{6}))?"[^>]*>([^<]+)</gi)].map((m) => ({ fill: m[1], text: m[2] ?? LIGHT_TEXT, code: m[3] }))
    const seen = [...chips(draw(NetworkDetail))]
    for (const id of SITE_ORDER) {
      seen.push(...chips(draw(SitePlate, { id, card: true, on: false, onOpen: () => {} })))
      Object.assign(useStore.getInitialState(), { inside: id })
      seen.push(...chips(draw(InsideBanner)))
    }
    expect(seen).toHaveLength(SITE_ORDER.length * 3)
    // The demo's sites include a light teal, on which white reads at only 3.4:1.
    expect(new Set(seen.map((c) => c.fill)).size).toBeGreaterThan(1)
    for (const c of seen) expect(contrast(c.text, c.fill), `${c.code} on ${c.fill}`).toBeGreaterThanOrEqual(AA)
  })

  it('reads on the whole of the top bar\'s and the site menu\'s chips, whose colour fades along them, in either theme', async () => {
    vi.resetModules()
    const { SITE_ORDER } = await import('../../data/sites')
    const { SiteChip } = await import('./TopBar')
    const accents = new Set<string>()
    for (const id of [...SITE_ORDER, 'ALL' as const]) {
      const html = renderToStaticMarkup(createElement(SiteChip, { id }))
      // The gradient runs from the colour to the colour at an alpha, laid over the surface the chip sits on.
      const [, from, to, alpha] = /background:linear-gradient\(160deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})([0-9a-f]{2})\)/i.exec(html)!
      expect(to).toBe(from)
      // Without a colour of its own, the white of the chip's class.
      const text = /[";]color:(#[0-9a-f]{6})/i.exec(html)?.[1] ?? (html.includes('text-white') ? LIGHT_TEXT : '')
      accents.add(from)
      // The bar and the menu are cards; the site in view is marked in the menu with the selected rows' blue.
      for (const [theme, c] of Object.entries(themes))
        for (const surface of ['card', 'brand-50']) {
          const end = mix(to, c[surface], Number.parseInt(alpha, 16) / 255)
          expect(contrast(text, from), `${id} on ${from}`).toBeGreaterThanOrEqual(AA)
          expect(contrast(text, end), `${id} on ${end}, its end over the ${theme} theme's ${surface}`).toBeGreaterThanOrEqual(AA)
        }
    }
    // The demo's teal site, on which white reads at 3.4:1 or less, among the blue ones.
    expect(accents.size).toBeGreaterThan(2)
  })
})
