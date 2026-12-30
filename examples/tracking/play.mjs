/**
 * Gives a gateway what a camera system that follows people and forklifts says: a line of JSON for each moment, with where
 * each of them is.
 *
 *   node play.mjs                 invented people and forklifts, for as long as it runs
 *   node play.mjs tracks.jsonl    a recording, at the pace it was made; also one file with a list of all the lines
 *   tail -F live.jsonl | node play.mjs -      what is being written now
 *
 * Where to: $LINDWORM_TELEMETRY, or the gateway on this computer. $LINDWORM_INGEST_TOKEN is sent along where there is one.
 */
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const URL = process.env.LINDWORM_TELEMETRY ?? 'http://127.0.0.1:8787/api/v2/tracking/telemetry?mapping=tracks'
const token = process.env.LINDWORM_INGEST_TOKEN
const wait = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)))

let failing = false
async function send(row) {
  let why = null
  try {
    const answer = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(row) })
    if (!answer.ok) why = `it answered ${answer.status}: ${await answer.text()}`
  } catch (error) {
    why = error.cause?.message ?? error.message
  }
  if (why && !failing) console.error(`The gateway did not take it: ${why}`)
  if (!why && failing) console.error('The gateway takes them again.')
  failing = why !== null
}

/** People who walk from spot to spot and stay a while, and forklifts that do the same faster. */
function* invented() {
  const some = (from, to) => from + Math.random() * (to - from)
  const spot = () => [some(-52, 52), some(-50, 50)]
  let last = 0
  const comes = (kind) => ({ id: ++last, kind, at: spot(), to: spot(), rests: some(0, 20), speed: kind === 'person' ? some(0.9, 1.5) : some(2, 3.5), unseen: 0 })
  const all = [...Array.from({ length: 24 }, () => comes('person')), ...Array.from({ length: 5 }, () => comes('forklift'))]
  const STEP = 1 / 6
  for (let frame = 0; ; frame++) {
    for (const one of all) {
      const [dx, dz] = [one.to[0] - one.at[0], one.to[1] - one.at[1]]
      const far = Math.hypot(dx, dz)
      if (one.rests > 0) one.rests -= STEP
      else if (far < one.speed * STEP) Object.assign(one, { to: spot(), rests: some(2, 25) })
      else one.at = [one.at[0] + (dx / far) * one.speed * STEP, one.at[1] + (dz / far) * one.speed * STEP]
      // Out of sight now and then; after long enough it is taken for another when it is seen again.
      if (one.unseen > 0) {
        one.unseen -= STEP
        if (one.unseen <= 0 && one.lost) Object.assign(one, { id: ++last, lost: false })
      } else if (Math.random() < STEP / 60) Object.assign(one, Math.random() < 0.2 ? { unseen: 10, lost: true } : { unseen: some(0.3, 3) })
    }
    const seen = all.filter((one) => one.unseen <= 0)
    yield { frame, wall_seconds: frame * STEP, tracks: seen.map(({ id, kind, at }) => ({ id, kind, xy: at.map((n) => n + some(-0.06, 0.06)), inferred: false })) }
  }
}

const [file] = process.argv.slice(2)
if (file === '-') {
  for await (const line of createInterface({ input: process.stdin })) if (line.trim()) await send(JSON.parse(line))
} else {
  const recorded = (text) => (text.trimStart().startsWith('[') ? JSON.parse(text) : text.split('\n').filter(Boolean).map((line) => JSON.parse(line)))
  const began = Date.now()
  let first = null
  for (const row of file ? recorded(readFileSync(file, 'utf8')) : invented()) {
    first ??= row.wall_seconds
    await wait(began + (row.wall_seconds - first) * 1000 - Date.now())
    await send(row)
  }
}
