import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { UsualFile } from '../src/twin/usual.ts'
import { habitOf, written, type Past } from './habits.ts'

/** What figures usually are, from records of them (docs/MODELS.md, "What is usual"). */
const HELP = `npm run -s usual -- (--file records.json | --dataset URL) --property NAME --out usual.json [options]

  --file FILE        records: [{ "id": "Riva Reno", "at": "2026-12-31T12:49", "value": 236 }, ...], "at" by the clocks there
  --dataset URL      a dataset of an Opendatasoft portal, such as
                     https://opendata.comune.bologna.it/api/explore/v2.1/catalog/datasets/disponibilita-parcheggi-storico
  --id, --at, --value NAME   its fields: which thing, when (taken as the clocks there, whatever zone it says), what
  --property NAME    the property of the model it is
  --least N          a lower figure is a fault of the counter and left out
  --credit TEXT      whose records they are
  --out FILE         the file for the model's "usual"

At least 65 weeks of readings, one or more an hour: a year, and 13 weeks to try it on.`

/** Months asked for: a year, the weeks kept back, and one to spare. */
const MONTHS = 17
/** Most groups a portal gives in one answer. */
const MOST = 20_000

function options(args: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < args.length; i += 2) {
    const [key, value] = [args[i], args[i + 1]]
    if (!/^--(file|dataset|id|at|value|property|least|credit|out)$/.test(key) || value === undefined) throw new Error(`"${key}" is not an option, or lacks its value\n\n${HELP}`)
    out[key.slice(2)] = value
  }
  return out
}

/** A portal's records, a month at a time: as groups, of which one answer may hold more than of records. */
async function asked({ dataset, id, at, value }: Record<string, string>): Promise<Past[]> {
  const out: Past[] = []
  const first = new Date()
  first.setUTCDate(1)
  for (let i = MONTHS - 1; i >= 0; i--) {
    const [from, to] = [i, i - 1].map((back) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - back, 1)).toISOString().slice(0, 10))
    const query = new URLSearchParams({ select: `max(${value}) as value`, where: `${at}>=date'${from}' and ${at}<date'${to}'`, group_by: `${id} as id,${at} as at`, limit: String(MOST) })
    const res = await fetch(`${dataset}/records?${query}`, { signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`${new URL(dataset).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const { results } = (await res.json()) as { results: Past[] }
    if (results.length >= MOST) throw new Error(`${from} has more readings than one answer holds`)
    for (const r of results) if (typeof r.value === 'number') out.push(r)
  }
  return out
}

try {
  const given = options(process.argv.slice(2))
  const { file, dataset, property, out, least, credit } = given
  if (!property || !out || !(file || (dataset && given.id && given.at && given.value))) throw new Error(HELP)
  const past = file ? (JSON.parse(readFileSync(file, 'utf8')) as Past[]) : await asked(given)
  const by = Map.groupBy(past, (r) => r.id)
  const made: UsualFile = { version: 1, ...(credit ? { credit } : {}), from: '', to: '', things: {} }
  const days = past.map((r) => r.at.slice(0, 10)).toSorted()
  ;[made.from, made.to] = [days[0], days.at(-1)]
  for (const [id, list] of [...by].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
    const found = habitOf(list, least === undefined ? undefined : Number(least))
    if ('problem' in found) {
      console.error(`${id}: left out, ${found.problem}`)
      continue
    }
    made.things[id] = { [property]: found.habit }
    for (const { hours, off, still, within } of found.tried) console.log(`${id}, ${hours} h ahead: off by ${off.toFixed(1)} (${still.toFixed(1)} if it stayed as it is), 8 times in 10 by less than ${within.toFixed(1)}`)
  }
  if (!Object.keys(made.things).length) throw new Error('nothing has readings enough')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, written(made))
  console.log(`${out}: ${Object.keys(made.things).length} things, ${made.from} to ${made.to}`)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
