import type { Page } from '@playwright/test'
import { audit, report, type Finding } from './axe'
import { answerForBologna, expect, expectSceneDrawn, isPhone, openApp, press, test } from './fixtures'

type Api = {
  getState(): { domain: string; clock: string; replaying: unknown; view: { floor?: string | null; hidden?: string[]; selection: { kind: string; id: string } | null }; entities: { id: string; type: string; status: string | null }[] }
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
  ['home', 'light'],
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

    if (model === 'home')
      await test.step('one command from the place’s card reaches many things', async () => {
        await page.keyboard.press('Escape')
        await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.select(null))
        if (phone) await press(page.locator('#sheet-tab-site'), info)
        const lit = async () => (await state(page)).entities.filter((e) => e.type === 'light' && e.status === 'on').length
        expect(await lit()).toBeGreaterThan(0)
        const leave = page.getByRole('button', { name: 'Leave home' })
        await leave.scrollIntoViewIfNeeded()
        await press(leave, info)
        await expect.poll(lit).toBe(0)
        await expect(page.getByRole('button', { name: 'Come home' })).toBeVisible()
        await audit(page, info, `${model}, left`, found)
      })

    if (model === 'city')
      await test.step('a state narrows the list, and a kind can be left out of the scene', async () => {
        await page.keyboard.press('Escape')
        await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.select(null))
        if (phone) await press(page.locator('#sheet-tab-site'), info)
        const eye = page.getByRole('button', { name: 'Leave out of the scene: Buildings' })
        await eye.scrollIntoViewIfNeeded()
        await press(eye, info)
        await expect.poll(async () => (await state(page)).view.hidden).toEqual(['building'])
        await expect(page).toHaveURL(/hide=building/)
        await audit(page, info, `${model}, a kind left out`, found)
        await press(page.getByRole('button', { name: /^Free-flowing \d/ }), info)
        const all = page.getByRole('button', { name: /Show all$/ })
        await expect(all).toContainText('Free-flowing')
        await audit(page, info, `${model}, a list narrowed`, found)
        await press(all, info)
        await expect(all).toBeHidden()
        // What is picked is drawn, though its kind was left out.
        await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.select({ kind: 'building', id: 'B-001' }))
        await expect.poll(async () => (await state(page)).view.hidden).toEqual([])
      })

    if (model === 'city' && phone)
      await test.step('Back closes the card, and a finger pulls the sheet down', async () => {
        await expect(page.locator('[data-card-head]').first()).toContainText('B-001')
        await page.goBack()
        await expect.poll(async () => (await state(page)).view.selection).toBeNull()
        expect((await state(page)).domain).toBe('city')
        const sheet = page.locator('[data-sheet-handle]')
        if ((await sheet.getAttribute('aria-expanded')) !== 'true') await press(sheet, info)
        await expect(sheet).toHaveAttribute('aria-expanded', 'true')
        // By its handle, down and up again.
        const drag = async (by: number) => {
          const box = (await sheet.boundingBox())!
          const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x, y + by / 2, { steps: 4 })
          await page.mouse.move(x, y + by, { steps: 4 })
          await page.mouse.up()
        }
        await drag(200)
        await expect(sheet).toHaveAttribute('aria-expanded', 'false')
        await page.waitForTimeout(500)
        await drag(-200)
        await expect(sheet).toHaveAttribute('aria-expanded', 'true')
        await page.waitForTimeout(500)
        const pull = (to: number) =>
          page.locator('#sheet-body').evaluate((el, y) => {
            el.scrollTop = 0
            const touch = (at: number) => new Touch({ identifier: 1, target: el, clientX: 200, clientY: at })
            const send = (type: string, at: number, on = true) => el.dispatchEvent(new TouchEvent(type, { touches: on ? [touch(at)] : [], changedTouches: [touch(at)], cancelable: true, bubbles: true }))
            send('touchstart', 500)
            send('touchmove', 520)
            send('touchmove', y)
            const drawn = el.closest<HTMLElement>('section')!.style.transform
            send('touchend', y, false)
            return drawn
          }, to)
        // Webkit's test build has no Touch to make one with.
        if (await page.evaluate(() => { try { return !!new Touch({ identifier: 1, target: document.body }) } catch { return false } })) {
          expect(await pull(530)).toBe('translateY(30px)')
          await expect(sheet).toHaveAttribute('aria-expanded', 'true')
          expect(await pull(600)).toBe('translateY(100px)')
          await expect(sheet).toHaveAttribute('aria-expanded', 'false')
        }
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

test('factory: where it has been busy is laid on the ground, of a place and of all of them, with no WCAG A or AA violations', async ({ page }, info) => {
  test.setTimeout(120_000)
  const phone = isPhone(info)
  const found: Finding[] = []
  await openApp(page, '/?domain=factory')
  if (phone) {
    await press(page.getByRole('button', { name: 'More', exact: true }), info)
    await press(page.locator('#more-menu').getByRole('button', { name: 'Where it has been busy' }), info)
  } else await page.keyboard.press('b')
  await expect(page.getByText('Where it has been busy', { exact: true }).first()).toBeVisible()
  // Counted anew every few seconds, and the first vehicle has to have come by somewhere.
  const spots = page.getByTitle('Show on the ground')
  await expect(spots.first()).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.world-pill').getByText('1', { exact: true })).toBeAttached()
  await audit(page, info, 'factory, where it has been busy', found)
  await press(page.getByRole('button', { name: 'Time spent' }), info)
  await expect(spots.first()).toContainText('min')
  await press(spots.first(), info)
  await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.setTheme('dark'))
  await audit(page, info, 'factory, where it has been busy, dark', found)
  if (!phone) {
    // Of the whole network, each spot says where it is.
    await page.keyboard.press('0')
    await expect(spots.first()).toContainText(/Hall|Utilities/)
    await page.keyboard.press('Escape')
    await expect(spots).toHaveCount(0)
  }
  expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
})

// A real town around real things: nothing of it is simulated, and the sun over it can be looked at.
test('bologna: its town, a building of it, and the sun over a building tried out, with no WCAG A or AA violations', async ({ page }, info) => {
  test.setTimeout(240_000)
  const phone = isPhone(info)
  const found: Finding[] = []
  const squares = new Set<string>()
  page.on('request', (request) => /\/towns\/bologna\/s.+\.json$/.test(request.url()) && squares.add(request.url()))
  await answerForBologna(page)
  await openApp(page, '/?domain=bologna')
  await expectSceneDrawn(page, 0.92)
  const credit = page.getByRole('link', { name: /OpenStreetMap/ })
  await expect(credit).toBeVisible({ timeout: 30_000 })
  await audit(page, info, 'bologna', found)

  await test.step('fetches the squares of the town it shows, and no others', async () => {
    await expect.poll(() => squares.size, { timeout: 60_000 }).toBeGreaterThan(5)
    // There are over 600, and the view opens on the middle of them.
    expect(squares.size).toBeLessThanOrEqual(phone ? 28 : 40)
  })

  await test.step("shows the city's own figures, whose they are, and nothing that is made up", async () => {
    await expect(page.getByText('334', { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: /CC BY 4\.0/ })).toBeVisible()
    if (phone) await press(page.getByRole('button', { name: 'More', exact: true }), info)
    await expect(page.getByRole('button', { name: /^(What if|Pause)/ }).filter({ visible: true })).toHaveCount(0)
    await expect(page.getByText('Alex Chen')).toHaveCount(0)
    if (phone) await page.keyboard.press('Escape')
  })

  if (!phone)
    await test.step('more lists than fit are reached with a mouse', async () => {
      const last = page.locator('[id^="ops-tab-"]').last()
      const more = page.locator('[data-strip-end="right"]')
      await expect(last).not.toBeInViewport({ ratio: 1 })
      // It glides, longer on a slow machine, and the arrow goes once there is no more: perhaps just as it is to be clicked. Not
      // waited for to stand still (`force`), which takes seconds where a frame of the town takes one.
      await expect(async () => {
        if (await more.isVisible()) await more.click({ force: true, timeout: 10_000 })
        await expect(last).toBeInViewport({ ratio: 1, timeout: 1_000 })
      }).toPass({ timeout: 60_000 })
      await expect(page.locator('[data-strip-end="left"]')).toBeVisible()
      await audit(page, info, 'bologna, the last of its lists', found)
    })

  await test.step('a building of the town is found by its name and has a card', async () => {
    if (phone) await press(page.getByRole('button', { name: 'Search', exact: true }), info)
    else await page.keyboard.press('/')
    await page.keyboard.type('prendiparte')
    await press(page.getByText('Torre dei Prendiparte').first(), info)
    await expect.poll(async () => (await state(page)).view.selection?.kind).toBe('town-building')
    await expect(page.locator('[data-card-head]').first()).toContainText('Torre dei Prendiparte')
    await audit(page, info, 'bologna, a building', found)
  })

  await test.step('the sun is looked at from it, on another day, with a building tried out', async () => {
    const open = page.getByRole('button', { name: 'Sun on this building' })
    await open.scrollIntoViewIfNeeded()
    await press(open, info)
    await press(page.getByRole('button', { name: 'Jun 21' }), info)
    const time = page.getByRole('slider', { name: 'Time of day' })
    await time.focus()
    await time.press('End')
    await expect(page.getByText('Below the horizon')).toBeVisible()
    const put = page.getByRole('button', { name: 'Put one here' })
    await put.scrollIntoViewIfNeeded()
    await press(put, info)
    await expect(page.getByRole('slider', { name: 'Height' })).toBeVisible()
    if (!phone) {
      // By hand: the building goes with the pointer.
      const pill = page.locator('.world-pill', { hasText: 'New building' })
      const from = (await pill.boundingBox())!
      const [x, y] = [from.x + from.width / 2, from.y + from.height + 25]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 40, y + 20, { steps: 4 })
      await page.mouse.move(x - 80, y + 40, { steps: 4 })
      await page.mouse.up()
      await expect.poll(async () => Math.round((await pill.boundingBox())!.x - from.x)).toBeLessThan(-50)
    }
    const map = page.getByRole('switch', { name: 'Hours of sun on the ground' })
    await map.scrollIntoViewIfNeeded()
    await press(map, info)
    await expect(map).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('Working it out')).toBeHidden({ timeout: 60_000 })
    await audit(page, info, 'bologna, the sun', found)
    await page.keyboard.press('Escape')
    await expect(time).toBeHidden()
  })

  await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.setTheme('dark'))
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await audit(page, info, 'bologna, dark', found)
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

// What a deployment's script adds to the cards: lines it answers now or later, and something it draws.
test('sections of a deployment’s own stand on the cards, over what an operator can do', async ({ page }, info) => {
  test.setTimeout(90_000)
  const found: Finding[] = []
  await page.route('**/orders.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export default (lw) => {
        let asked = 0
        lw.addSection({ id: 'orders', kinds: ['machine'], title: 'Maintenance', every: 1, rows: async (ref) => [{ label: 'Work order', value: 'WO-' + ref.id + ' planned with the supplier for the week after the holidays' }, { label: 'Asked', value: ++asked > 1 ? 'again' : 'once' }, { label: 'Fed from', value: 'CMP-1', to: { kind: 'compressor', id: 'CMP-1' } }] })
        lw.addSection({ id: 'drawn', kinds: ['machine', 'site'], title: 'Manual', draw: (el, ref) => { el.innerHTML = '<a href="#manual">Manual of ' + ref.id + '</a>'; return () => (window.gone = ref.id) } })
        lw.addSection({ id: 'none', rows: () => null, title: 'Nothing to say' })
      }`,
    }),
  )
  await openApp(page, '/', { domain: 'factory', extensions: ['./orders.js'] })
  await page.evaluate(() => (window as unknown as { Lindworm: Api }).Lindworm.select({ kind: 'machine', id: 'MIL-02' }))
  if (isPhone(info)) {
    const sheet = page.locator('[data-sheet-handle]')
    if ((await sheet.getAttribute('aria-expanded')) !== 'true') await press(sheet, info)
  }
  const orders = page.locator('[data-section="orders"]')
  await expect(orders).toContainText('WO-MIL-02')
  await expect(orders).toContainText('again')
  const manual = page.getByRole('link', { name: 'Manual of MIL-02' })
  // As the keyboard comes to it.
  await manual.focus()
  await expect(page.getByText('Nothing to say')).toHaveCount(0)
  // The actions stay the card's last row, wherever it is scrolled to.
  const foot = page.locator('.card-foot')
  await expect.poll(async () => (await foot.boundingBox())!.y - (await manual.boundingBox())!.y).toBeGreaterThan(0)
  await audit(page, info, 'a card with sections of its own', found)
  await press(orders.getByRole('button', { name: 'CMP-1' }), info)
  await expect.poll(async () => (await state(page)).view.selection).toEqual({ kind: 'compressor', id: 'CMP-1' })
  await expect(manual).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { gone?: string }).gone)).toBe('MIL-02')
  expect(found, `axe found WCAG violations:\n${report(found)}`).toEqual([])
})
