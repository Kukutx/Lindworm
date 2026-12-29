import { appendFile, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Journal, JournalEntry } from './twin'

const DAY_MS = 86_400_000

/**
 * A gateway's reports in files, one a day (`plant-2026-04-19.jsonl`), so that a restart finds the state and the recent
 * past again. A line is what was taken in at once. Files are only ever added to: how long to keep them is up to whoever
 * runs the gateway. `days`: how many back are read again.
 */
export function fileJournal(dir: string, id: string, days: number, { now = Date.now, log = console.error }: { now?: () => number; log?: (line: string) => void } = {}): Journal {
  mkdirSync(dir, { recursive: true })
  const fileOf = (t: number) => {
    const at = new Date(t)
    return `${id}-${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}.jsonl`
  }
  let queue = Promise.resolve()
  let failing = false
  /** The files written to since the start. */
  const begun = new Set<string>()
  return {
    write(entry) {
      const file = join(dir, fileOf(entry.t))
      // The last line there may have been cut off: this one is not to be added to it.
      const start = begun.has(file) || !existsSync(file) ? '' : '\n'
      begun.add(file)
      // One after another, so that lines are in the order things were said.
      queue = queue.then(
        () =>
          new Promise((resolve) =>
            appendFile(file, `${start}${JSON.stringify(entry)}\n`, (error) => {
              if (error && !failing) log(`[waretrack] ${file} cannot be written, so a restart will not know of this: ${error.message}`)
              failing = !!error
              resolve()
            }),
          ),
      )
    },
    settled: () => queue,
    *read() {
      const from = now() - days * DAY_MS
      const files = readdirSync(dir)
        .filter((name) => name.startsWith(`${id}-`) && /^\d{4}-\d\d-\d\d\.jsonl$/.test(name.slice(id.length + 1)) && name >= fileOf(from))
        .sort()
      for (const name of files) {
        for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
          if (!line) continue
          let entry: JournalEntry
          try {
            entry = JSON.parse(line) as JournalEntry
          } catch {
            // The last line of a gateway that was cut off while writing.
            continue
          }
          if (typeof entry?.t === 'number' && Array.isArray(entry.reports)) yield entry
        }
      }
    },
  }
}
