import type { Page } from '@playwright/test'
import { audit, report, type Finding } from './axe'
import { expect, isPhone, openApp, press, test } from './fixtures'

/**
 * Runs the demo's clock until the chart's left edge cuts a visit to its last minutes, then stops it there. That bar,
 * drawn at its least width beside its bay's name, is the timeline's tightest target, and it shows only now and then:
 * without the wait an audit would catch it by chance. The clock is stopped in the frame the bar is seen in, while
 * a little of the visit is still in view; with none in view, the clock runs on at 4× to the next.
 */
async function holdCutBar(page: Page) {
  const speed = page.getByRole('group', { name: 'Simulation speed' })
  await speed.getByRole('button', { name: '4×' }).click()
  await page.waitForFunction(
    () => {
      // Drawn wider than its minutes in view, which are still a quarter of a minute or more.
      const cut = [...document.querySelectorAll<HTMLElement>('[data-cut="left"]')].some((bar) => {
        const minutes = parseFloat(bar.style.width)
        return minutes >= 0.25 && bar.getBoundingClientRect().width > (bar.parentElement!.getBoundingClientRect().width * minutes) / 100 + 0.5
      })
      if (cut) document.querySelector<HTMLButtonElement>('[role="group"] button[aria-label="Pause"]')?.click()
      return cut
    },
    null,
    { polling: 'raf', timeout: 80_000 },
  )
  await expect(speed.getByRole('button', { name: 'Resume' })).toBeVisible()
  await expect(page.locator('[data-cut="left"]').first()).toBeVisible()
}

test('the main states have no WCAG A or AA violations', async ({ page }, info) => {
  // Room to wait for a visit at the timeline's edge (holdCutBar).
  test.setTimeout(120_000)
  const found: Finding[] = []
  await openApp(page)

  if (isPhone(info)) {
    await audit(page, info, 'phone, site view', found)
    await press(page.locator('[data-sheet-handle]'), info)
    await expect(page.locator('#sheet-body')).toBeVisible()
    await audit(page, info, 'phone, sheet open', found)
    await press(page.locator('#sheet-tab-trucks'), info)
    await press(page.locator('[data-pick^="truck:"]').first(), info)
    await expect(page.locator('#sheet-panel [data-card-head]')).toBeVisible()
    await audit(page, info, 'phone, a truck card', found)
    await press(page.getByRole('button', { name: 'More', exact: true }), info)
    await press(page.locator('#more-menu').getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }), info)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('#more-menu')).toBeVisible()
    await audit(page, info, 'phone, dark, menu open', found)
    await page.keyboard.press('Escape')
    await expect(page.locator('#more-menu')).toBeHidden()
    await audit(page, info, 'phone, dark, a truck card', found)
  } else {
    // First, while the demo's opening minutes have a visit at the chart's edge; the clock runs on after it.
    await press(page.locator('#ops-tab-timeline'), info)
    await holdCutBar(page)
    await audit(page, info, 'desktop, timeline', found)
    // A truck chosen from its visit's bar: the bar ringed, the truck's card open.
    await press(page.locator('button:not([aria-expanded]):not([data-cut]):has(> .timeline-bar)').first(), info)
    const card = page.locator('[data-card^="truck:"]')
    await expect(card.locator('[data-card-head]')).toBeVisible()
    await expect(page.locator('.timeline-bar.ring-2').first()).toBeVisible()
    await audit(page, info, 'desktop, timeline, a truck chosen', found)
    await press(card.getByRole('button', { name: 'Close', exact: true }), info)
    await expect(card).toBeHidden()
    await press(page.getByRole('group', { name: 'Simulation speed' }).getByRole('button', { name: 'Resume' }), info)
    await press(page.locator('#ops-tab-docks'), info)
    await audit(page, info, 'desktop, site view', found)
    await press(page.locator('#ops-tab-trucks'), info)
    await press(page.locator('[data-pick^="truck:"]').first(), info)
    await expect(page.locator('[data-card^="truck:"] [data-card-head]')).toBeVisible()
    await audit(page, info, 'desktop, a truck card', found)
    await press(page.getByRole('button', { name: 'Choose site', exact: true }), info)
    await expect(page.locator('#site-menu')).toBeVisible()
    await audit(page, info, 'desktop, site menu open', found)
    await press(page.locator('#site-menu button').filter({ hasText: 'Network overview' }), info)
    await expect(page.locator('[data-card="network"]')).toBeVisible()
    await audit(page, info, 'desktop, network view', found)
    await press(page.getByRole('button', { name: 'Switch to the dark theme' }), info)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await audit(page, info, 'desktop, dark, network view', found)
    await press(page.locator('#ops-tab-docks'), info)
    await press(page.locator('[data-pick^="dock:"]').first(), info)
    await expect(page.locator('[data-card^="dock:"] [data-card-head]')).toBeVisible()
    await audit(page, info, 'desktop, dark, a dock card', found)
  }

  expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
})
