import type { Feed } from './follow'
import { hasItems, mapMessage, type Mapping } from './mapping'
import type { FeedModel } from './model'
import { reportProblem, TWIN_API_VERSION, type EntityPatch, type TwinCommand, type TwinMessage, type TwinSnapshot } from './protocol'

/**
 * Follows public interfaces straight from the view, with no gateway between: open data that anybody may read, such as a
 * city's car parks and air stations. Each is asked every so often and read by a mapping, as a gateway's connectors are.
 * It asks and never tells: what has to be signed in to, kept for later or operated goes through a gateway.
 */

/** Seconds between two questions, unless said; and the fewest there may be: these are other people's servers. */
export const EVERY = { unless: 120, least: 20 }
/** How long an interface may take to answer, in ms. */
const PATIENCE_MS = 20_000

type Out = { seq: number } & TwinMessage

/** Puts a report over what was known of the same thing. */
const over = (was: EntityPatch | undefined, now: EntityPatch): EntityPatch => ({ ...was, ...now, ...(was?.properties || now.properties ? { properties: { ...was?.properties, ...now.properties } } : {}) })

/** `clock`: minutes since midnight where the model is. */
export function publicFeed(feeds: readonly FeedModel[], clock: () => number, ask: typeof fetch = (...args) => fetch(...args)): Feed<TwinSnapshot, TwinMessage, TwinCommand> {
  const known = new Map<string, EntityPatch>()
  /** When each source last named a thing, for those whose things are forgotten. */
  const named = feeds.map(() => new Map<string, number>())
  let seq = 0

  /** What a source's answer comes to, put over what is known. */
  function take(message: unknown, mapping: Mapping, last: Map<string, number>): TwinMessage[] {
    const out: TwinMessage[] = []
    const now = Date.now()
    const drop = (id: string) => {
      last.delete(id)
      if (known.delete(id)) out.push({ type: 'gone', id })
    }
    for (const report of mapMessage(message, mapping)) {
      if (reportProblem(report)) continue
      if ('event' in report) continue
      if (report.type === 'gone') {
        drop(report.id)
        continue
      }
      const entity = { at: now, ...report } as EntityPatch
      known.set(entity.id, over(known.get(entity.id), entity))
      last.set(entity.id, now)
      out.push({ type: 'entity', entity })
    }
    if (mapping.forget !== undefined && hasItems(message, mapping)) for (const [id, t] of [...last]) if (now - t >= mapping.forget * 1000 && t !== now) drop(id)
    return out
  }

  return {
    snapshot: () => Promise.resolve({ version: TWIN_API_VERSION, seq, clock: clock(), entities: [...known.values()], events: [] }),
    subscribe(onMessage, onLink) {
      const up = feeds.map(() => null as boolean | null)
      let linked: boolean | null = null
      let stopped = false
      const tell = (message: TwinMessage) => onMessage({ ...message, seq: ++seq } as Out)
      const one = async ({ url, mapping }: FeedModel, i: number) => {
        try {
          // Nothing of the reader goes along: no cookie, and not the address of this page.
          const res = await ask(url, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(PATIENCE_MS) })
          if (!res.ok) throw new Error(`it answered ${res.status}`)
          const messages = take(await res.json(), mapping, named[i])
          if (stopped) return
          if (!messages.length && up[i] === null) console.warn(`[lindworm] nothing in the answer of ${new URL(url).host} fits the model; see "items" and "id" in its mapping`)
          up[i] = true
          tell({ type: 'clock', clock: clock() })
          for (const message of messages) tell(message)
        } catch (error) {
          if (stopped) return
          // Said once, not at every attempt.
          if (up[i] !== false) console.error(`[lindworm] ${new URL(url).host}: ${(error as Error).message}`)
          up[i] = false
        }
        // One that answers is enough to be following something; what a silent one tells of shows no news by itself.
        const now = up.some(Boolean) ? true : up.every((u) => u === false) ? false : null
        if (now !== null && now !== linked) onLink?.((linked = now))
      }
      const timers = feeds.map((feed, i) => {
        void one(feed, i)
        // A page nobody looks at asks nothing.
        return setInterval(() => void (globalThis.document?.hidden || one(feed, i)), (feed.every ?? EVERY.unless) * 1000)
      })
      return () => {
        stopped = true
        timers.forEach(clearInterval)
      }
    },
    send: () => Promise.resolve({ ok: false, reason: 'forbidden' }),
  }
}
