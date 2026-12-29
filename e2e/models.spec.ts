import type { Page } from '@playwright/test'
import { audit, report, type Finding } from './axe'
import { expect, expectSceneDrawn, isPhone, openApp, press, test } from './fixtures'

type Api = {
  getState(): { domain: string; clock: string; replaying: unknown; view: { selection: { kind: string; id: string } | null }; entities: { id: string; type: string; status: string | null }[] }
  startReplay(minutesAgo?: number): boolean
  stopReplay(): void
  setTheme(theme: string): void
}
const state = (page: Page) => page.evaluate(() => (window as unknown as { WareTrack: Api }).WareTrack.getState())

// The twins drawn from a file (docs/MODELS.md): the same shell and the same checks, whatever the business.
for (const [model, type] of [
  ['factory', 'machine'],
  ['microgrid', 'battery'],
] as const)
  test(`${model}: draws, lists, picks, looks ahead and back, with no WCAG A or AA violations`, async ({ page }, info) => {
    test.setTimeout(120_000)
    const phone = isPhone(info)
    const found: Finding[] = []
    await openApp(page, `/?domain=${model}&tab=${type}`)
    await expectSceneDrawn(page, 0.92)
    expect((await state(page)).domain).toBe(model)
    await expect(page.locator('[data-kpi] > *')).toHaveCount(3)

    await test.step('a row of a list opens its card', async () => {
      if (phone) {
        await press(page.locator('[data-sheet-handle]'), info)
        await press(page.locator(`#sheet-tab-${type}`), info)
      } else await press(page.locator(`#ops-tab-${type}`), info)
      await audit(page, info, `${model}, the list`, found)
      const row = page.locator(`[data-pick^="${type}:"]`).first()
      const id = (await row.getAttribute('data-pick'))!.slice(type.length + 1)
      await press(row, info)
      await expect.poll(async () => (await state(page)).view.selection).toEqual({ kind: type, id })
      await expect(page.locator('[data-card-head]').first()).toContainText(id)
      await audit(page, info, `${model}, a card`, found)
    })

    await test.step('a what-if is worked out', async () => {
      if (phone) {
        await press(page.getByRole('button', { name: 'More', exact: true }), info)
        await press(page.locator('#more-menu').getByRole('button', { name: 'What if' }), info)
      } else await page.keyboard.press('w')
      const slider = page.getByRole('slider').first()
      await expect(slider).toBeVisible()
      await slider.press('End')
      await expect(page.getByText('With the changes')).toBeVisible({ timeout: 30_000 })
      await audit(page, info, `${model}, a what-if`, found)
      await slider.press('Escape')
      await expect(slider).toBeHidden()
    })

    await test.step('the past can be shown and left', async () => {
      await expect.poll(() => page.evaluate(() => (window as unknown as { WareTrack: Api }).WareTrack.startReplay(5))).toBe(true)
      await expect(page.getByLabel('Replay', { exact: true })).toBeVisible()
      expect((await state(page)).replaying).toBeTruthy()
      await audit(page, info, `${model}, a replay`, found)
      await page.evaluate(() => (window as unknown as { WareTrack: Api }).WareTrack.stopReplay())
      await expect(page.getByLabel('Replay', { exact: true })).toBeHidden()
    })

    await page.evaluate(() => (window as unknown as { WareTrack: Api }).WareTrack.setTheme('dark'))
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await audit(page, info, `${model}, dark`, found)
    expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
  })
