import type { Page } from '@playwright/test'
import { answerForBologna, expect, isPhone, openApp, test } from './fixtures'

/**
 * Words against the boxes they stand in: every example in every language, its lists and a card of each kind. A longer
 * word in one language is seen by nobody who works in another, so a machine looks (MISTAKES.md, 2026-12-30).
 */
const EXAMPLES = ['warehouse', 'factory', 'microgrid', 'hospital', 'city', 'home', 'bologna']
const LANGUAGES = ['en', 'zh', 'it']

type Api = {
  getState(): { entities?: { id: string; type: string }[] }
  select(ref: { kind: string; id: string } | null): boolean
  setLanguage(lang: string): void
}
declare const window: Window & { Lindworm: Api }

/**
 * The texts on the page that run past a side of the box they stand in, or over another text. The box is the nearest
 * element around the text with a background or a border of its own. Text that ends in an ellipsis is cut short on purpose,
 * and a row that scrolls sideways fades out where it goes on; a word cut through at its side is neither.
 */
function overruns(): string[] {
  type Box = { left: number; right: number; top: number; bottom: number }
  const SLACK = 0.75
  const found: string[] = []
  const texts: { say: string; at: Box; home: Element }[] = []
  const painted = (s: CSSStyleDeclaration) => !/^rgba\(.*, 0\)$|^transparent$/.test(s.backgroundColor) || (parseFloat(s.borderLeftWidth) > 0 && parseFloat(s.borderRightWidth) > 0)
  const walker = document.createTreeWalker(document.getElementById('root')!, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const say = node.textContent!.trim()
    const parent = node.parentElement!
    // What stands in the scene goes with it and may be anywhere, over anything.
    if (!say || parent.closest('.world-pill, .sr-only, svg, title') || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const r = range.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const at: Box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    let home: Element | null = null
    for (let el: Element | null = parent; el && el.id !== 'root'; el = el.parentElement) {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      // An inline element is as wide as its text whatever happens.
      if (style.display !== 'inline' && style.overflowX !== 'visible') {
        const cut = Math.max(box.left - at.left, at.right - box.right)
        const seen = at.bottom > box.top + 1 && at.top < box.bottom - 1 && at.right > box.left + 1 && at.left < box.right - 1
        if (cut > SLACK && seen && style.textOverflow !== 'ellipsis' && style.maskImage === 'none') found.push(`"${say}" is cut off, ${cut.toFixed(1)} px of it`)
        at.left = Math.max(at.left, box.left)
        at.right = Math.min(at.right, box.right)
        at.top = Math.max(at.top, box.top)
        at.bottom = Math.min(at.bottom, box.bottom)
      }
      if (!home && painted(style)) {
        home = el
        const over = Math.max(box.left - at.left, at.right - box.right)
        if (over > SLACK) found.push(`"${say}" runs ${over.toFixed(1)} px past its box`)
      }
    }
    if (home && at.right - at.left > 1 && at.bottom - at.top > 1) texts.push({ say, at, home })
  }
  // Lines set close share a few pixels of height without touching; half a line shared is one text over the other.
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const [a, b] = [texts[i], texts[j]]
      if (a.home !== b.home) continue
      const wide = Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left)
      const high = Math.min(a.at.bottom, b.at.bottom) - Math.max(a.at.top, b.at.top)
      if (wide > 1 && high > Math.min(a.at.bottom - a.at.top, b.at.bottom - b.at.top) / 2) found.push(`"${a.say}" and "${b.say}" lie over one another`)
    }
  return found
}

const drawn = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

for (const example of EXAMPLES)
  test(`${example}: every word stays in its box, in every language`, async ({ page, browserName }, info) => {
    // One engine is enough for widths: they all lay the same fonts out by the same rules.
    test.skip(browserName !== 'chromium', 'measured in Chromium')
    test.setTimeout(150_000)
    const phone = isPhone(info)
    await answerForBologna(page)
    // A handful of the town's buildings is enough for the words of their cards, and drawing them all takes a software renderer minutes.
    await page.route('**/towns/bologna.json', async (route) => {
      const square = await (await route.fetch({ url: route.request().url().replace('.json', '/s0_0.json') })).json()
      await route.fulfill({ json: { ...square, buildings: square.buildings.slice(0, 20), ways: [], grounds: [], trees: [] } })
    })
    await openApp(page, example === 'warehouse' ? '/?quality=low' : `/?domain=${example}&quality=low`)
    // The scene is not looked at here, and out of sight it is not drawn: the panels have the machine to themselves.
    await page.addStyleTag({ content: 'div:has(> div > canvas), canvas { display: none !important } *, *::before, *::after { transition: none !important; animation-duration: 0s !important }' })
    const prefix = phone ? 'sheet-tab-' : 'ops-tab-'
    if (phone) await page.locator('[data-sheet-handle]').click()
    const tabs = await page.locator(`[id^="${prefix}"]`).evaluateAll((all) => all.map((el) => el.id))
    const found = new Set<string>()
    let looked = 0
    const look = async (where: string) => {
      await drawn(page)
      looked++
      for (const line of await page.evaluate(overruns)) found.add(`${where}: ${line}`)
    }
    for (const lang of LANGUAGES) {
      await page.evaluate((l) => window.Lindworm.setLanguage(l), lang)
      await page.evaluate(() => window.Lindworm.select(null))
      // What is picked in no list has a card all the same.
      const picks = new Map<string, string>(example === 'bologna' ? [['town-building', '1']] : [])
      for (const tab of tabs) {
        await page.locator(`#${tab}`).evaluate((el: HTMLElement) => el.click())
        await look(`${lang}, ${tab}`)
        // Chosen without a pointer or the focus on it, as an address or an alert does.
        const [shown, strip] = await page.locator(`#${tab}`).evaluate((el) => [el, el.closest('[role="tablist"]')!].map((e) => e.getBoundingClientRect().toJSON() as DOMRect))
        if (shown.left < strip.left - 1 || shown.right > strip.right + 1) found.add(`${lang}, ${tab}: the tab that shows is out of view`)
        for (const key of await page.locator('[data-pick]').evaluateAll((all) => all.map((el) => el.getAttribute('data-pick')!))) {
          const kind = key.split(':')[0]
          if (!picks.has(kind)) picks.set(kind, key.slice(kind.length + 1))
        }
      }
      for (const [kind, id] of picks) {
        await page.evaluate((ref) => window.Lindworm.select(ref), { kind, id })
        await look(`${lang}, the card of ${kind} ${id}`)
      }
    }
    expect(looked, 'lists and cards looked at').toBeGreaterThan(LANGUAGES.length * 2)
    expect([...found], 'texts that run out of their box or over one another').toEqual([])
  })
