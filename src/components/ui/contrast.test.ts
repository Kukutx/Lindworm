import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CARRIERS } from '../../data/catalog'
import { DARK_TEXT, LIGHT_TEXT, contrast, mix, textOn } from './contrast'

// The colour tokens of both themes, read from the stylesheet itself. From disk: an import would hand the file to the CSS pipeline, which tests leave out.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const css = fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]))
const light = tokens(css.slice(css.indexOf('@theme'), css.indexOf(':root {')))
const dark = { ...light, ...tokens(css.slice(css.indexOf(":root[data-theme='dark']"))) }
const themes = { light, dark }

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

  it.each(Object.entries(themes))('holds for the dock timeline’s bars in the %s theme', (_, c) => {
    for (const carrier of Object.values(CARRIERS)) {
      // On now and booked visits the id sits on the carrier's own colour.
      expect(contrast(textOn(carrier.color), carrier.color), carrier.name).toBeGreaterThanOrEqual(AA)
      // Past visits are the colour washed into the card, with the theme's secondary text.
      expect(contrast(c['ink-2'], mix(carrier.color, c.card, 0.34)), `${carrier.name}, past`).toBeGreaterThanOrEqual(AA)
    }
  })

  it('rims every carrier dot on the dark theme, so that a dark carrier still shows on the card (3:1, as for a shape)', () => {
    const at = css.indexOf(":root[data-theme='dark'] .carrier-dot {")
    expect(at).toBeGreaterThan(0)
    const rule = css.slice(at, css.indexOf('}', at))
    const share = Number(/box-shadow: 0 0 0 1px color-mix\(in srgb, var\(--dot\) (\d+)%, var\(--color-ink\)\);/.exec(rule)![1]) / 100
    for (const carrier of Object.values(CARRIERS)) {
      expect(contrast(mix(carrier.color, dark.ink, share), dark.card), carrier.name).toBeGreaterThanOrEqual(3)
      // Bluepeak's navy, without its rim, was all but lost on the card.
      if (carrier.id === 'bluepeak') expect(contrast(carrier.color, dark.card)).toBeLessThan(1.5)
    }
    // The light theme's dots are as they were.
    expect(css.slice(css.indexOf('.carrier-dot {'), css.indexOf('}', css.indexOf('.carrier-dot {')))).not.toContain('box-shadow')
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
