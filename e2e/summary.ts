import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter'

// Colour codes in an error message, for a plain line.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

type Row = { passed: number; failed: number; skipped: number; ms: number; browser: string; failures: string[]; allowed: number }

/** One short line per engine and screen at the end of the run, with what failed under it. */
export default class Summary implements Reporter {
  private rows = new Map<string, Row>()

  onTestEnd(test: TestCase, result: TestResult) {
    const name = test.parent.project()?.name ?? '?'
    let row = this.rows.get(name)
    if (!row) this.rows.set(name, (row = { passed: 0, failed: 0, skipped: 0, ms: 0, browser: '', failures: [], allowed: 0 }))
    row.ms += result.duration
    row.browser ||= result.annotations.find((a) => a.type === 'browser')?.description ?? ''
    row.allowed += result.annotations.filter((a) => a.type === 'axe allowed').length
    if (result.status === 'skipped') row.skipped++
    else if (result.status === test.expectedStatus) row.passed++
    else {
      row.failed++
      // The message up to its first blank line, a few lines at most: an axe failure lists its findings there.
      const text = (result.error?.message ?? result.status).replace(ANSI, '').trim().split(/\n\s*\n/)[0]
      const lines = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('<') && !/^\s{6}/.test(l))
      row.failures.push(`${test.title}: ${lines.slice(0, 5).map((l) => l.trim().slice(0, 160)).join('\n        ')}`)
    }
  }

  onEnd(result: FullResult) {
    // Nothing ran (`--list`, or stopped before the first test ended): nothing to sum up.
    if (!this.rows.size) return
    const secs = (ms: number) => `${Math.round(ms / 1000)} s`
    const lines = ['', `Browser check: ${result.status} in ${secs(result.duration)}`]
    const width = Math.max(0, ...[...this.rows.keys()].map((k) => k.length))
    for (const [name, r] of this.rows) {
      const counts = [`${r.passed} passed`, r.failed && `${r.failed} FAILED`, r.skipped && `${r.skipped} skipped`, r.allowed && `${r.allowed} allowed axe findings`].filter(Boolean).join(', ')
      lines.push(`  ${name.padEnd(width)}  ${counts.padEnd(34)} ${secs(r.ms).padStart(6)}  ${r.browser}`)
      for (const f of r.failures) lines.push(`      x ${f}`)
    }
    console.log(lines.join('\n'))
  }

  printsToStdio() {
    return true
  }
}
