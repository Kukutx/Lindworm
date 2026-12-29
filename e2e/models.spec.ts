import type { Page } from '@playwright/test'
import { audit, report, type Finding } from './axe'
import { expect, expectSceneDrawn, isPhone, openApp, press, test } from './fixtures'

type Api = {
  getState(): { domain: string; clock: string; replaying: unknown; view: { floor?: string | null; selection: { kind: string; id: string } | null }; entities: { id: string; type: string; status: string | null }[] }
  startReplay(minutesAgo?: number): boolean
  stopReplay(): void
  select(ref: { kind: string; id: string } | null): boolean
  setTheme(theme: string): void
}
const state = (page: Page) => page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.getState())

// The twins drawn from a file (docs/MODELS.md): the same shell and the same checks, whatever the business.
for (const [model, type] of [
  ['factory', 'machine'],
  ['microgrid', 'battery'],
  ['hospital', 'bay'],
  ['city', 'road'],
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
        await expect(page.getByText('80 kW', { exact: true }).first()).toBeVisible()
      })

    if (model === 'hospital')
      await test.step('a storey is chosen, and a pick shows its own', async () => {
        const floors = page.getByRole('group', { name: 'Floors' })
        await press(floors.getByRole('button', { name: '1 · Wards' }), info)
        expect((await state(page)).view.floor).toBe('1')
        // What was picked is on the storey left.
        await expect.poll(async () => (await state(page)).view.selection).toBeNull()
        await audit(page, info, `${model}, another storey`, found)
        await press(floors.getByRole('button', { name: 'Whole building' }), info)
        await expect.poll(async () => (await state(page)).view.floor).toBeNull()
        await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.select({ kind: 'theatre', id: 'TABLE-1' }))
        await expect.poll(async () => (await state(page)).view.floor).toBe('2')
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
      await expect.poll(() => page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.startReplay(5))).toBe(true)
      await expect(page.getByLabel('Replay', { exact: true })).toBeVisible()
      expect((await state(page)).replaying).toBeTruthy()
      await audit(page, info, `${model}, a replay`, found)
      await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.stopReplay())
      await expect(page.getByLabel('Replay', { exact: true })).toBeHidden()
    })

    await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.setTheme('dark'))
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await audit(page, info, `${model}, dark`, found)
    expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
  })

// A deployment's own file: found at the address its settings name, with what the built-in models do not use.
test('a model of one’s own: an alert leads to what its cause has a hold on', async ({ page }, info) => {
  test.setTimeout(90_000)
  const phone = isPhone(info)
  const found: Finding[] = []
  await page.route('**/pumps.json', (route) =>
    route.fulfill({
      json: {
        version: 1,
        id: 'pumps',
        title: 'Pump house',
        places: [{ id: 'A', name: 'Pump house', origin: [0, 0], size: [40, 30], structures: [{ shape: 'prism', size: [0.4], outline: [[-18, -13], [18, -13], [18, 2], [4, 2], [4, 13], [-18, 13]], holes: [[[-12, -8], [-6, -8], [-6, -2], [-12, -2]]], color: '#e0a050' }, { shape: 'prism', size: [5], at: [0, 0.4, 0], outline: [[6, -12], [17, -12], [17, 1], [12, 1], [6, -5]], color: '#5b8def' }] }],
        types: {
          pump: { label: 'Pump', size: [3, 3, 3], properties: { on: { label: 'On', kind: 'flag', initial: false } }, status: { value: "on ? 'on' : 'off'", states: { on: { label: 'Running', tone: 'green' }, off: { label: 'Stopped', tone: 'red' } } } },
          valve: { label: 'Valve', size: [3, 4, 3], parts: [{ shape: 'cylinder', size: [3, 4], color: '#22a559' }, { shape: 'sphere', size: [2], at: [0, 4, 0], color: '#d9822b' }], properties: { from: { label: 'Fed by', kind: 'ref' } } },
        },
        entities: [
          { id: 'P-1', type: 'pump', place: 'A', at: [-2, -8] },
          { id: 'V-{n}', type: 'valve', place: 'A', at: [-14, 6], repeat: { count: 3, step: [5, 0], pad: 1 }, properties: { from: 'P-1' } },
        ],
        kpis: [{ key: 'pumps', label: 'Pumps running', value: "count('pump', 'on')" }],
        rules: [{ id: 'off', type: 'pump', when: 'on == false', severity: 'critical', text: '{id} has stopped', affects: ['valve[from]'] }],
      },
    }),
  )
  await openApp(page, '/', { domain: 'model', model: './pumps.json' })
  await expectSceneDrawn(page, 0.92)
  expect((await state(page)).domain).toBe('pumps')
  await press(page.getByRole('button', { name: /^Notifications/ }), info)
  const alert = page.getByRole('button', { name: /P-1 has stopped/ })
  await expect(alert).toContainText('V-2')
  await audit(page, info, 'the bell, what an alert affects', found)
  await press(alert, info)
  const concern = page.locator('[data-concern="off"]')
  await expect(concern).toBeVisible()
  await audit(page, info, 'a card, what an alert affects', found)
  await press(concern.getByRole('button', { name: /V-2/ }), info)
  await expect.poll(async () => (await state(page)).view.selection).toEqual({ kind: 'valve', id: 'V-2' })
  if (!phone) await expect(page.locator('[data-card-head]').first()).toContainText('V-2')
  expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
})
