import fs from 'node:fs'
import type { Page, TestInfo } from '@playwright/test'
import axe, { type AxeResults } from 'axe-core'
import { expect, isPhone, openApp, press, settle, test } from './fixtures'

/** WCAG 2.0, 2.1 and 2.2, levels A and AA. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/**
 * Findings that are not defects of the app, by rule and by the element's selector or HTML, each with its reason.
 * Never add a real defect here to make the check pass: fix it, or let the check fail until it is fixed. Empty
 * for now: the 3D canvas raises no finding, and every finding so far has been a real defect.
 */
const ALLOWED: { rule: string; target: RegExp; why: string }[] = []

type Finding = { state: string; rule: string; impact: string; help: string; nodes: string[] }

/** Runs axe on the page as it is now; findings outside the allow-list are added to `found`. */
async function audit(page: Page, info: TestInfo, state: string, found: Finding[]) {
  await settle(page)
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(axe.source)
  const result = await page.evaluate((tags) => (window as unknown as { axe: typeof axe }).axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), TAGS) as AxeResults
  // In full beside the test's other output, for whoever fixes a finding.
  if (result.violations.length) fs.writeFileSync(info.outputPath(`axe ${state.replace(/[^\w]+/g, ' ').trim()}.json`), JSON.stringify(result.violations, null, 2))
  for (const v of result.violations) {
    const nodes = v.nodes
      .filter((n) => {
        const target = n.target.join(' ')
        const allowed = ALLOWED.find((a) => a.rule === v.id && (a.target.test(target) || a.target.test(n.html)))
        if (allowed) info.annotations.push({ type: 'axe allowed', description: `${v.id} on ${target}: ${allowed.why}` })
        return !allowed
      })
      .map((n) => `${n.html.replace(/\s+/g, ' ').slice(0, 140)}${n.any[0]?.message ? `\n      ${n.any[0].message.slice(0, 200)}` : ''}`)
    if (nodes.length) found.push({ state, rule: v.id, impact: v.impact ?? '', help: v.help, nodes })
  }
}

const report = (found: Finding[]) =>
  found.map((f) => `[${f.state}] ${f.rule} (${f.impact}): ${f.help}\n    ${f.nodes.slice(0, 6).join('\n    ')}${f.nodes.length > 6 ? `\n    … and ${f.nodes.length - 6} more` : ''}`).join('\n')

test('the main states have no WCAG A or AA violations', async ({ page }, info) => {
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
    await audit(page, info, 'desktop, site view', found)
    await press(page.locator('#ops-tab-trucks'), info)
    await press(page.locator('[data-pick^="truck:"]').first(), info)
    await expect(page.locator('[data-card^="truck:"] [data-card-head]')).toBeVisible()
    await audit(page, info, 'desktop, a truck card', found)
    await press(page.locator('#ops-tab-timeline'), info)
    await audit(page, info, 'desktop, timeline', found)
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
