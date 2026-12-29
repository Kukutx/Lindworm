import type { Page, TestInfo } from '@playwright/test'
import { expect, expectSceneDrawn, isPhone, openApp, press, settle, test } from './fixtures'

/** Opens a list of the operations panel, or of the phone's sheet. */
async function openList(page: Page, info: TestInfo, tab: 'docks' | 'trucks' | 'forklifts' | 'timeline') {
  const button = page.locator(isPhone(info) ? `#sheet-tab-${tab}` : `#ops-tab-${tab}`)
  await press(button, info)
  await expect(button).toHaveAttribute('aria-selected', 'true')
}

/** Opens the top bar's More menu (a phone's; a desktop keeps these controls in the bar). */
async function openMore(page: Page, info: TestInfo) {
  await press(page.getByRole('button', { name: 'More', exact: true }), info)
  await expect(page.locator('#more-menu')).toBeVisible()
}

/** What is selected, as the page's own API says. */
const selection = (page: Page) => page.evaluate(() => (window as { Lindworm?: { getState(): { view: { selection: unknown } } } }).Lindworm!.getState().view.selection)

test('loads without errors, draws the scene and shows the panels', async ({ page }, info) => {
  await openApp(page)
  await expectSceneDrawn(page)
  await expect(page.locator('[data-kpi] > *')).toHaveCount(3)
  await expect(page.locator('[data-kpi]')).toContainText('Stock on hand')
  if (!isPhone(info)) {
    await expect(page.locator('html')).toHaveAttribute('data-layout', 'desktop')
    await expect(page.locator('#ops-panel')).toBeVisible()
    await expect(page.locator('[id^="ops-tab-"]')).toHaveCount(4)
    await expect(page.locator('[data-card="site:WH-01"]')).toBeVisible()
    return
  }

  await expect(page.locator('html')).toHaveAttribute('data-layout', 'phone')
  const sheet = page.locator('section.sheet')
  const handle = page.locator('[data-sheet-handle]')
  const body = page.locator('#sheet-body')
  await expect(sheet).toBeVisible()
  await expect(sheet.locator('[role="tablist"] [role="tab"]')).toHaveCount(5)
  await test.step('the sheet opens and closes with its handle', async () => {
    const top = async () => (await sheet.boundingBox())!.y
    const closed = await top()
    await expect(handle).toHaveAttribute('aria-expanded', 'false')
    await expect(body).toBeHidden()
    await press(handle, info)
    await expect(handle).toHaveAttribute('aria-expanded', 'true')
    await expect.poll(top).toBeLessThan(closed - 200)
    await expect(body).toBeVisible()
    await expect(page.locator('#sheet-panel [data-pick]').first()).toBeVisible()
    await press(handle, info)
    await expect(handle).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(top).toBeGreaterThan(closed - 2)
    await expect(body).toBeHidden()
  })
})

test('picks a site, a truck and a dock through the interface', async ({ page }, info) => {
  await openApp(page)
  const phone = isPhone(info)

  await test.step('a site, from the top bar', async () => {
    await press(page.getByRole('button', { name: /^Choose site/ }), info)
    await expect(page.locator('#site-menu')).toBeVisible()
    await press(page.locator('#site-menu button').filter({ hasText: 'WH-02' }), info)
    await expect(page.locator('#site-menu')).toBeHidden()
    if (phone) {
      await press(page.locator('#sheet-tab-site'), info)
      await expect(page.locator('[data-sheet-handle]')).toHaveAttribute('aria-expanded', 'true')
      await expect(page.locator('#sheet-panel [data-card-head]')).toContainText('WH-02')
    } else {
      await expect(page.locator('[data-card="site:WH-02"] [data-card-head]')).toContainText('WH-02')
    }
  })

  for (const kind of ['truck', 'dock'] as const) {
    await test.step(`a ${kind}, from its list`, async () => {
      await openList(page, info, kind === 'truck' ? 'trucks' : 'docks')
      const row = page.locator(`[data-pick^="${kind}:"]`).first()
      const pick = (await row.getAttribute('data-pick'))!
      const id = pick.slice(kind.length + 1)
      await press(row, info)
      await expect.poll(() => selection(page)).toEqual({ kind, id })
      // The desktop's card for it (the one before may still be fading out), or the sheet's.
      const head = (phone ? page.locator('#sheet-panel') : page.locator(`[data-card="${pick}"]`)).locator('[data-card-head]')
      await expect(head).toBeVisible()
      // A dock's id is its site and its label; the card names the label.
      await expect(head).toContainText(kind === 'dock' ? id.slice(id.indexOf(':') + 1) : id)
      // Closed, the list comes back (on a phone the card took its place).
      await press(head.getByRole('button', { name: 'Close' }), info)
      await expect(head).toBeHidden()
      await expect.poll(() => selection(page)).toBeNull()
    })
  }
})

test('an alert about a product opens the stock at its line', async ({ page }, info) => {
  await openApp(page)
  // Two sites are short of the same gloves; a pick from the scene, let go by the first alert, had found the sheet collapsed.
  await page.evaluate(() => (window as unknown as { Lindworm: { select(ref: unknown): void } }).Lindworm.select({ kind: 'forklift', id: 'FL-01' }))
  for (const site of ['WH-03', 'WH-05']) {
    await press(page.getByRole('button', { name: /^Notifications/ }), info)
    await press(page.locator('#notifications-list button').filter({ hasText: `Nitrile Gloves stock is low at ${site}` }), info)
    const line = page.locator(`[data-part="${site}:gloves"]`)
    await expect(line).toHaveClass(/pointed-out/)
    await expect(line).toBeInViewport()
    await expect(line).toContainText('Low Stock')
  }
})

test('switches to the dark theme and to Chinese', async ({ page }, info) => {
  await openApp(page)
  const phone = isPhone(info)
  const html = page.locator('html')

  await test.step('the dark theme', async () => {
    await expect(html).toHaveAttribute('data-theme', 'light')
    if (phone) {
      await openMore(page, info)
      await press(page.locator('#more-menu').getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }), info)
    } else {
      await press(page.getByRole('button', { name: 'Switch to the dark theme' }), info)
    }
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await settle(page)
    // The panels take the dark colours: a KPI card's background is dark, its figure light.
    const colours = await page.locator('[data-kpi] > *').first().evaluate((el) => {
      const lum = (css: string) => {
        const [r, g, b] = (css.match(/[\d.]+/g) ?? []).map(Number)
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
      }
      const value = el.querySelector('.text-ink') ?? el
      return { bg: lum(getComputedStyle(el).backgroundColor), text: lum(getComputedStyle(value).color) }
    })
    expect(colours.bg, 'KPI card background').toBeLessThan(0.3)
    expect(colours.text, 'KPI card figure').toBeGreaterThan(0.6)
    await expectSceneDrawn(page)
  })

  await test.step('Chinese', async () => {
    const kpi = page.locator('[data-kpi]')
    await expect(kpi).toContainText('Stock on hand')
    // A phone's menu is still open, with the language beside the theme.
    const menu = phone ? page.locator('#more-menu') : page.locator('header')
    await press(menu.getByRole('group', { name: 'Language' }).getByRole('button', { name: '中' }), info)
    await expect(kpi).toContainText('在库库存')
    await expect(kpi).not.toContainText('Stock on hand')
    await expect(html).toHaveAttribute('lang', 'zh-CN')
    await expect(page.getByRole('button', { name: /^选择站点/ })).toBeVisible()
  })
})
