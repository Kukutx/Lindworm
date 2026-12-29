import type { Feed } from './follow'

/**
 * HTTP statuses that answer a command with a body that says whether it was accepted: rejected, but the backend was
 * reached. 413 (too large) and 415 (not JSON) come from the reference server's own limits. Any other status is a
 * broken link.
 */
export const COMMAND_ANSWERS: readonly number[] = [400, 403, 404, 409, 413, 415]

/** How long a snapshot or a command may take, answer included, before the link counts as broken. */
export const REQUEST_TIMEOUT_MS = 10_000
/** Waits before opening the stream again after it has failed for good: doubling from the first to the last. */
export const RECONNECT_MS = { first: 1000, max: 30_000 }

/** A wait of `ms` with up to a quarter more, so that views cut off together do not all come back at once. */
export const jitter = (ms: number) => ms + Math.random() * ms * 0.25

/** A request and the reading of its answer, given up after `REQUEST_TIMEOUT_MS`. */
async function within<T>(url: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await read(await fetch(url, { ...init, signal: controller.signal }))
  } finally {
    clearTimeout(timer)
  }
}

/**
 * A backend over plain HTTP, whatever the state it speaks of: a JSON snapshot, a server-sent-event stream
 * and a POST for commands. Each time the stream opens the source takes a
 * fresh snapshot.
 *
 * The browser reconnects a stream that drops by itself, but gives up for good
 * when the server answers with an error (a proxy's 502 while the backend
 * restarts, say). Then this opens it again, waiting longer each time.
 */
export function httpFeed<S extends { seq: number }, M, C>(base: string): Feed<S, M, C> {
  return {
    snapshot() {
      return within(`${base}/snapshot`, { cache: 'no-store' }, (res) => {
        if (!res.ok) throw new Error(`snapshot failed: ${res.status}`)
        return res.json()
      })
    },
    subscribe(onMessage, onLink) {
      let stream: EventSource | null = null
      let retry: ReturnType<typeof setTimeout> | undefined
      let wait = RECONNECT_MS.first
      let stopped = false

      const later = () => {
        if (stopped || retry) return
        retry = setTimeout(open, jitter(wait))
        wait = Math.min(wait * 2, RECONNECT_MS.max)
      }
      function open() {
        retry = undefined
        try {
          stream = new EventSource(`${base}/stream`)
        } catch (error) {
          // A base the browser cannot make an address of: the link is down, like any other failure.
          console.error('[waretrack] could not open the stream', error)
          onLink?.(false)
          return later()
        }
        const mine = stream
        mine.onopen = () => {
          wait = RECONNECT_MS.first
          onLink?.(true)
        }
        mine.onerror = () => {
          onLink?.(false)
          if (mine.readyState !== EventSource.CLOSED) return
          mine.close()
          later()
        }
        mine.onmessage = (e) => onMessage(JSON.parse(e.data))
      }

      open()
      return () => {
        stopped = true
        clearTimeout(retry)
        stream?.close()
      }
    },
    send(command) {
      return within(`${base}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) }, (res) => {
        // 200 carries { ok: true }; 400, 403, 404, 409, 413 and 415 carry { ok: false, reason }. Anything else is a broken link.
        if (res.ok || COMMAND_ANSWERS.includes(res.status)) return res.json()
        throw new Error(`command failed: ${res.status}`)
      })
    },
  }
}

/** What a gateway has kept, as a recording's file; null from a backend that keeps nothing. */
export const readHistory = (base: string): Promise<string | null> =>
  within(`${base}/history`, { cache: 'no-store' }, async (res) => {
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`history failed: ${res.status}`)
    return res.text()
  })
