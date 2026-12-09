import { describe, expect, it } from 'vitest'

// index.html as shipped, read from disk.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const css = fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])

/** Runs the page's inline script against a stand-in browser and returns the theme it set. */
function firstTheme({ search = '', saved, storage = true, system }: { search?: string; saved?: string; storage?: boolean; system?: 'dark' | 'light' }) {
  const root = { dataset: {} as Record<string, string> }
  const localStorage = {
    getItem(key: string) {
      if (!storage) throw new Error('SecurityError')
      return key === 'waretrack.theme' && saved !== undefined ? saved : null
    },
  }
  const matchMedia = system && ((query: string) => ({ matches: query === '(prefers-color-scheme: dark)' && system === 'dark' }))
  const run = new Function('location', 'localStorage', 'matchMedia', 'window', 'document', inline[0])
  run({ search }, localStorage, matchMedia, { matchMedia }, { documentElement: root })
  return root.dataset.theme
}

describe('the first paint', () => {
  it('has one inline script, which sets the theme before the stylesheet paints', () => {
    expect(inline).toHaveLength(1)
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('</head>'))
  })

  it('picks the theme as the app does: the link, then the reader’s choice, then the system', () => {
    expect(firstTheme({ search: '?theme=dark', saved: 'light', system: 'light' })).toBe('dark')
    expect(firstTheme({ search: '?site=WH-02&theme=light', saved: 'dark', system: 'dark' })).toBe('light')
    expect(firstTheme({ saved: 'dark', system: 'light' })).toBe('dark')
    expect(firstTheme({ saved: 'light', system: 'dark' })).toBe('light')
    expect(firstTheme({ system: 'dark' })).toBe('dark')
    expect(firstTheme({ system: 'light' })).toBe('light')
  })

  it('ignores values it does not know, storage that refuses, and a browser without matchMedia', () => {
    expect(firstTheme({ search: '?theme=blue', saved: 'dark', system: 'light' })).toBe('dark')
    expect(firstTheme({ saved: 'sepia', system: 'dark' })).toBe('dark')
    expect(firstTheme({ storage: false, system: 'dark' })).toBe('dark')
    expect(firstTheme({ search: '?theme=dark', storage: false, system: 'light' })).toBe('dark')
    expect(firstTheme({})).toBe('light')
  })

  it('gives a phone browser’s bar the page colour of each theme, as the stylesheet has it', () => {
    const app = (block: string) => block.match(/--color-app:\s*(#[0-9a-f]{6})/i)?.[1]
    const light = app(css.slice(css.indexOf('@theme'), css.indexOf(':root {')))
    const dark = app(css.slice(css.indexOf(":root[data-theme='dark']")))
    expect(light).toBeDefined()
    expect(dark).toBeDefined()
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: light)" content="${light}" />`)
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${dark}" />`)
  })

  it('shows a loading bar in the root until the app replaces it, with its styles in the stylesheet', () => {
    expect(html).toMatch(/<div id="root"><div class="boot">.*role="progressbar".*<\/div><\/div>/)
    for (const rule of ['.boot {', '.boot-bar {', '.boot-bar::after {']) expect(css).toContain(rule)
  })
})
