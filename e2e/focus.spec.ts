import type { Page } from '@playwright/test'
import { expect, focusedName, isPhone, openApp, press, test } from './fixtures'

// Keyboard focus where it has broken before (MISTAKES.md): checked on the element itself, after each key.

/** Presses Tab until the focus is on an element matching `selector`, at most `limit` times. */
async function tabTo(page: Page, selector: string, limit = 40) {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate((s) => !!document.activeElement?.matches(s), selector)) return
  }
  throw new Error(`Tab did not reach ${selector} in ${limit} presses; the focus is on ${await focusedName(page)}`)
}

/** Marks the focused element with `token`, to tell later whether the focus is on that same element (not one drawn anew). */
const mark = (page: Page, token: string) =>
  page.evaluate((token) => {
    const el = document.activeElement as (Element & { wtMark?: string }) | null
    if (el) el.wtMark = token
  }, token)
const onMarked = (page: Page, token: string) => page.evaluate((token) => (document.activeElement as (Element & { wtMark?: string }) | null)?.wtMark === token, token)

test('keyboard focus stays on what the keyboard used, as details and cards open and close', async ({ page }, info) => {
  await openApp(page)
  const phone = isPhone(info)
  const panel = phone ? '#sheet-panel' : '#ops-panel'

  await test.step('Tab to a timeline bar, Enter opens its details, Esc brings the focus back to it', async () => {
    const tab = page.locator(phone ? '#sheet-tab-timeline' : '#ops-tab-timeline')
    await press(tab, info)
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await tab.focus()
    // A visit that is over: its bar has details of its own (the others open their truck's card).
    await tabTo(page, `${panel} button[aria-expanded]`)
    await mark(page, 'bar')
    const focused = page.locator(':focus')
    await expect(focused).toHaveAttribute('aria-expanded', 'false')

    await page.keyboard.press('Enter')
    const details = page.locator(`${panel} [role="group"]`)
    await expect(details).toBeVisible()
    expect(await onMarked(page, 'bar'), `after Enter the focus is on ${await focusedName(page)}, not the same bar`).toBe(true)
    await expect(focused).toHaveAttribute('aria-expanded', 'true')

    // Into the details, then out with Esc.
    await page.keyboard.press('Tab')
    expect(await details.evaluate((el) => el.contains(document.activeElement)), `Tab after the bar went to ${await focusedName(page)}, not its details`).toBe(true)
    await page.keyboard.press('Escape')
    await expect(details).toBeHidden()
    expect(await onMarked(page, 'bar'), `after Esc the focus is on ${await focusedName(page)}, not the bar that opened the details`).toBe(true)
    await expect(page.locator(':focus')).toHaveAttribute('aria-expanded', 'false')
  })

  await test.step("a card's Close gives the focus back to the row that opened it", async () => {
    const tab = page.locator(phone ? '#sheet-tab-docks' : '#ops-tab-docks')
    await press(tab, info)
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await tab.focus()
    await tabTo(page, `${panel} [data-pick^="dock:"]`)
    await mark(page, 'row')
    const pick = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.pick!)
    await page.keyboard.press('Enter')
    const head = page.locator(phone ? '#sheet-panel [data-card-head]' : `[data-card="${pick}"] [data-card-head]`)
    await expect(head).toBeVisible()

    const close = head.getByRole('button', { name: 'Close' })
    await close.focus()
    await expect(close).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(head).toBeHidden()
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.pick ?? null), { message: 'the focus after closing the card' }).toBe(pick)
    // On a desktop the row stayed where it was; a phone's sheet draws its list anew.
    if (!phone) expect(await onMarked(page, 'row'), 'the focus is on the same row element').toBe(true)
  })
})

test('on a phone, a card opened from the search gives the focus back to the Search button', async ({ page }, info) => {
  test.skip(!isPhone(info), 'the search field stays on a desktop')
  await openApp(page)
  await page.keyboard.press('/')
  await page.keyboard.type('FL-01')
  await page.keyboard.press('Enter')
  const close = page.locator('#sheet-panel').getByRole('button', { name: 'Close', exact: true })
  await expect(close).toBeVisible()
  await close.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => focusedName(page), { message: 'the focus after closing the card' }).toContain('Search')
})
