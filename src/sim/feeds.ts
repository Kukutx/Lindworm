import type { Feed } from '../protocol/contract'

/**
 * The contract over plain HTTP: a JSON snapshot, a server-sent-event stream
 * and a POST for commands. EventSource reconnects by itself; each time the
 * stream opens the source takes a fresh snapshot.
 */
export function httpFeed(base = '/api/v1'): Feed {
  return {
    async snapshot() {
      const res = await fetch(`${base}/snapshot`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`snapshot failed: ${res.status}`)
      return res.json()
    },
    subscribe(onMessage, onLink) {
      const stream = new EventSource(`${base}/stream`)
      stream.onopen = () => onLink?.(true)
      stream.onerror = () => onLink?.(false)
      stream.onmessage = (e) => onMessage(JSON.parse(e.data))
      return () => stream.close()
    },
    async send(command) {
      const res = await fetch(`${base}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
      // 200 carries { ok: true }; 400, 404 and 409 carry { ok: false, reason }. Anything else is a broken link.
      if (res.ok || res.status === 400 || res.status === 404 || res.status === 409) return res.json()
      throw new Error(`command failed: ${res.status}`)
    },
  }
}
