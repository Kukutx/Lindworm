import fs from 'node:fs'
import type { Page, TestInfo } from '@playwright/test'
import axe, { type AxeResults } from 'axe-core'
import { settle } from './fixtures'

/** WCAG 2.0, 2.1 and 2.2, levels A and AA. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/**
 * Findings that are not defects of the app, by rule and by the element's selector or HTML, each with its reason.
 * Never add a real defect here to make the check pass: fix it, or let the check fail until it is fixed. Empty
 * for now: the 3D canvas raises no finding, and every finding so far has been a real defect.
 */
const ALLOWED: { rule: string; target: RegExp; why: string }[] = []

export type Finding = { state: string; rule: string; impact: string; help: string; nodes: string[] }

/** Runs axe on the page as it is now; findings outside the allow-list are added to `found`. */
export async function audit(page: Page, info: TestInfo, state: string, found: Finding[]) {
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

export const report = (found: Finding[]) =>
  found.map((f) => `[${f.state}] ${f.rule} (${f.impact}): ${f.help}\n    ${f.nodes.slice(0, 6).join('\n    ')}${f.nodes.length > 6 ? `\n    … and ${f.nodes.length - 6} more` : ''}`).join('\n')
