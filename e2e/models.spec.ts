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
      // The address has chosen the tab; on a phone a tap on it opens the sheet.
      await press(page.locator(phone ? `#sheet-tab-${type}` : `#ops-tab-${type}`), info)
      await audit(page, info, `${model}, the list`, found)
      const row = page.locator(`[data-pick^="${type}:"]`).first()
      const id = (await row.getAttribute('data-pick'))!.slice(type.length + 1)
      await press(row, info)
      await expect.poll(async () => (await state(page)).view.selection).toEqual({ kind: type, id })
      await expect(page.locator('[data-card-head]').first()).toContainText(id)
      await audit(page, info, `${model}, a card`, found)
    })

    if (model === 'microgrid')
      await test.step('a command that has to be told something asks for it', async () => {
        const open = page.getByRole('button', { name: 'Limit its power…' })
        await press(open, info)
        const field = page.getByRole('spinbutton', { name: /Most power/ })
        const send = page.getByRole('button', { name: 'Send', exact: true })
        await expect(field).toHaveValue('150')
        await field.fill('900')
        await expect(send).toBeDisabled()
        await audit(page, info, `${model}, a command's form`, found)
        await field.fill('80')
        await field.press('Enter')
        await expect(field).toBeHidden()
        await expect(open).toBeFocused()
        await expect(page.getByText(/is limited to 80 kW/).first()).toBeAttached()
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
