import { inflateSync } from 'node:zlib'
import { test as base, expect, type Locator, type Page, type TestInfo } from '@playwright/test'

type Engine = 'chromium' | 'firefox' | 'webkit'

/**
 * Console messages and page errors that are known and harmless. Every other console error or warning, uncaught
 * error, failed request or error status fails the test that saw it. Add an entry only for what is not a defect of
 * the app, with the reason, and only for the engines that show it (`engines`; every engine if left out); `once`
 * allows it once a page load, and fails the test on its second time.
 */
export const ALLOWED_MESSAGES: { text: RegExp; engines?: readonly Engine[]; once?: boolean; why: string }[] = [
  {
    text: /^THREE\.Clock: This module has been deprecated/,
    why: 'react-three-fiber 9.8 still creates a THREE.Clock, which three 0.186 deprecates; nothing to change until it moves to THREE.Timer',
  },
  {
    text: /^\[\.WebGL-0x[0-9a-f]+\]GL Driver Message \(OpenGL, Performance, [^)]*\): GPU stall due to ReadPixels/,
    engines: ['chromium'],
    why: "a driver's note on speed, shown by some drivers and by the software renderer of a machine without a GPU: the panels' thumbnails are drawn once and read back on purpose (src/scene/thumbnails.ts)",
  },
  {
    text: /^WebGL context was lost\.$/,
    engines: ['firefox'],
    // A second one is the scene's own context lost.
    once: true,
    why: 'webgl2Available (src/scene/capability.ts) releases its test context on purpose as the page loads, which Firefox reports',
  },
  {
    text: /^WebGL warning: draw\w+: Depth texture comparison requests \(e\.g\. `LINEAR`\) Filtering, but behavior is implementation-defined/,
    engines: ['firefox'],
    why: 'three.js shadow maps compare depth with linear filtering, which WebGL leaves to the driver; a note, not an error',
  },
  {
    text: /^WebGL warning: draw\w+: Drawing to a destination rect smaller than the viewport rect/,
    engines: ['firefox'],
    why: 'where the pixel ratio makes half pixels (390 x 1.75), three.js rounds the canvas down and its viewport up: one pixel at most, past the edge',
  },
  {
    text: /^MouseEvent\.moz(Pressure|InputSource) is deprecated/,
    engines: ['firefox'],
    why: 'react-three-fiber copies every property of a pointer event it hands on, and Firefox notes that two of them are old names; nothing here reads them',
  },
  {
    text: /^ResizeObserver loop completed with undelivered notifications\.$/,
    engines: ['webkit'],
    why: "now and then as a panel changes size: the spec's guard against endless resize loops, which leaves the rest of a frame's resize notifications for the next frame; nothing is lost and nothing repeats",
  },
]

/** Firefox wraps its own warnings as `[JavaScript Warning: "…" {file: … line: …}]`; the text inside is what is matched. */
const unwrap = (text: string) => /^\[JavaScript (?:Warning|Error): "([\s\S]*?)"(?: \{[\s\S]*\})?\]$/.exec(text)?.[1] ?? text

export const isPhone = (info: TestInfo) => info.project.name.endsWith('-phone')

/**
 * Whether a console message or page error in `page` is in `list` for this engine, counting the `once` entries
 * since the page's document last loaded: a reload or a new address, not a change of the address within the same
 * document (history.replaceState). The load's request comes before anything the new document logs; what the old
 * document logs between that request and the new one taking its place counts for the new load (no spec reloads the
 * app today).
 */
export function allowedIn(page: Page, browserName: Engine, list = ALLOWED_MESSAGES) {
  const seen = new Map<RegExp, number>()
  page.on('request', (r) => {
    if (!r.isNavigationRequest()) return
    // A navigation's request made before its frame exists (a popup's first) has no frame to ask for: not this page's load.
    let frame
    try {
      frame = r.frame()
    } catch {
      return
    }
    if (frame === page.mainFrame()) seen.clear()
  })
  return (text: string) => {
    const entry = list.find((a) => a.text.test(text) && (!a.engines || a.engines.includes(browserName)))
    if (!entry) return false
    seen.set(entry.text, (seen.get(entry.text) ?? 0) + 1)
    return !entry.once || seen.get(entry.text) === 1
  }
}

export const test = base.extend<{ problems: string[] }>({
  // Collects what goes wrong in the page while the test runs, and fails the test with it at the end.
  problems: [
    async ({ page, browserName }, use, info) => {
      const channel = info.project.use.channel
      info.annotations.push({ type: 'browser', description: `${channel ?? browserName} ${page.context().browser()?.version() ?? ''}` })
      const problems: string[] = []
      const allowed = allowedIn(page, browserName)
      // A canvas in the page that loses its WebGL context is the scene's (the capability probe's is never in the page),
      // which not every engine reports on its own.
      await page.addInitScript(() =>
        addEventListener('webglcontextlost', (e) => console.error(`A WebGL context in the page was lost (${(e.target as Element).tagName.toLowerCase()})`), true),
      )
      page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return
        const text = unwrap(m.text())
        if (allowed(text)) return
        problems.push(`console.${m.type()}: ${text.slice(0, 500)}`)
      })
      page.on('pageerror', (e) => {
        if (allowed(e.message)) return
        // A stack usually starts with the name and message; WebKit's does not.
        const head = `${e.name}: ${e.message}`
        problems.push(`page error: ${(e.stack?.startsWith(head) ? e.stack : `${head}\n${e.stack ?? ''}`).trim().slice(0, 800)}`)
      })
      page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} (${r.failure()?.errorText})`))
      page.on('response', (r) => {
        if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`)
      })
      await use(problems)
      expect(problems, 'the page logged errors or unknown warnings, threw, or had a request fail').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/**
 * Opens the app at `path` with the default settings (a contributor's own public/lindworm.config.json is not
 * used) and waits until the scene and the panels are in place.
 */
export async function openApp(page: Page, path = '/', config: Record<string, unknown> = {}) {
  await page.route('**/lindworm.config.json', (route) => route.fulfill({ json: config }))
  await page.goto(path)
  await page.waitForFunction(() => !!(window as { Lindworm?: unknown }).Lindworm && !!document.querySelector('canvas'))
  await expect(page.locator('[data-kpi]')).toBeVisible()
  await settle(page)
}

/** The city of Bologna's own interface, answered here as it answers. */
export async function answerForBologna(page: Page) {
  const cars = [['VIII Agosto', 28, 625], ['Riva Reno', 205, 470], ['Autostazione', 101, 257]].map(([parcheggio, posti_liberi, posti_totali]) => ({ parcheggio, posti_liberi, posti_totali, ora: '17:29' }))
  await page.route('https://opendata.comune.bologna.it/**', (route) => route.fulfill({ json: { total_count: 3, results: cars }, headers: { 'Access-Control-Allow-Origin': '*' } }))
}

/** Waits for the panels' entrance and any other finite animation to end. */
export async function settle(page: Page) {
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          // A bar's width follows the live figures, so one is nearly always moving; endless ones never end.
          .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity || (a as CSSTransition).transitionProperty === 'width'),
      null,
      { timeout: 4000, polling: 100 },
    )
    .catch(() => {})
  await page.waitForTimeout(250)
}

/** A tap on a touch screen, a click elsewhere. */
export async function press(target: Locator, info: TestInfo) {
  if (isPhone(info)) await target.tap()
  else await target.click()
}

/**
 * Whether the 3D canvas has drawn a scene: a screenshot of the canvas alone (the panels and labels hidden),
 * sampled on a grid. A canvas that failed to draw is one flat colour. `most`: the share of one colour it may have, for
 * a scene that stands on open ground.
 */
export async function expectSceneDrawn(page: Page, most = 0.85) {
  const canvas = page.locator('canvas').first()
  await expect(canvas).toBeVisible()
  // The scene's layer fades in once the first frame is drawn.
  const opacity = () =>
    canvas.evaluate((el) => {
      let o = 1
      for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity)
      return o
    })
  await expect.poll(opacity, { timeout: 10_000 }).toBeGreaterThan(0.99)
  const shot = await page.screenshot({ style: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' })
  const { width, height, rgba } = decodePng(shot)
  const counts = new Map<number, number>()
  const cols = 48
  const rows = 30
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = Math.floor(((i + 0.5) / cols) * width)
      const y = Math.floor(((j + 0.5) / rows) * height)
      const o = (y * width + x) * 4
      // Four bits a channel: the same surface under slightly different light counts once.
      const key = ((rgba[o] >> 4) << 8) | ((rgba[o + 1] >> 4) << 4) | (rgba[o + 2] >> 4)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  const top = Math.max(...counts.values()) / (cols * rows)
  expect(counts.size, 'distinct colours sampled on the canvas').toBeGreaterThanOrEqual(12)
  expect(top, 'share of the most common colour on the canvas').toBeLessThan(most)
}

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what Playwright's screenshots are) to RGBA. */
export function decodePng(png: Buffer): { width: number; height: number; rgba: Uint8Array } {
  let pos = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat: Buffer[] = []
  while (pos < png.length) {
    const len = png.readUInt32BE(pos)
    const type = png.toString('ascii', pos + 4, pos + 8)
    const data = png.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      const depth = data[8]
      const colour = data[9]
      if (depth !== 8 || (colour !== 2 && colour !== 6) || data[12] !== 0) throw new Error(`unexpected PNG format (depth ${depth}, colour type ${colour}, interlace ${data[12]})`)
      channels = colour === 6 ? 4 : 3
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = new Uint8Array(width * height * 4)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const cur = new Uint8Array(stride)
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0
      const b = prev[i]
      const c = i >= channels ? prev[i - channels] : 0
      let v = line[i]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = v & 255
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      out[o] = cur[x * channels]
      out[o + 1] = cur[x * channels + 1]
      out[o + 2] = cur[x * channels + 2]
      out[o + 3] = channels === 4 ? cur[x * channels + 3] : 255
    }
    prev = cur
  }
  return { width, height, rgba: out }
}

/** The element that has the keyboard focus, described for a failure message. */
export const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return 'the page'
    return `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60)}"`
  })
