import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Drawn as on a phone: the layout's media query matches, and nothing else does.
async function phone() {
  vi.resetModules()
  const { PHONE_QUERY } = await import('../../app/layout')
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === PHONE_QUERY, addEventListener() {}, removeEventListener() {} }))
  const { world } = await import('../../sim/world')
  const { primeWorld } = await import('../../sim/simulation')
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
    expect(html).toContain(`aria-label="Choose site · ${world.sites['WH-01'].name}"`)
    // The brand is the mark alone, still named for a screen reader.
    expect(html).toContain('<span class="sr-only">WareTrack</span>')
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

  it('inside a building, the way back out sits above the sheet with the site named', async () => {
    const { draw, show, world } = await phone()
    const { InsideBanner } = await import('./InsideBanner')
    show({ inside: 'WH-01', sheet: false })
    const html = draw(InsideBanner)
    expect(html).toContain('Back to the yard')
    expect(html).toContain('>Inside<')
    expect(html).toContain(`>${world.sites['WH-01'].name}<`)
    expect(html).toContain('bottom:98px')
  })
})
