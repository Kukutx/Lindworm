import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * The HTTP face of the contract in `src/protocol/contract.ts`, independent of
 * what serves it: the Vite dev server (`mockApi.ts`) and the standalone
 * reference server (`standalone.ts`) both mount this.
 *
 *   GET  /api/v1/snapshot   full state
 *   GET  /api/v1/stream     server-sent events, one contract Message per event
 *   POST /api/v1/commands   an operator Command → CommandResult
 *                           200 accepted · 400 malformed · 403 not allowed · 404 no such entity · 409 not applicable now
 *   GET  /api/v1/health     { ok, clients, seq }
 *
 * Reference server only, not part of the contract:
 *
 *   POST /api/v1/debug/drop   closes every open stream, to exercise reconnection
 */
export interface Backend {
  step(dt: number): void
  snapshot(): { seq: number }
  poll(): unknown[]
  command(c: unknown): { ok: true } | { ok: false; reason: string }
}

const STEP_MS = 100
const PUBLISH_MS = 250
const HEARTBEAT_MS = 15_000
const MAX_BODY = 16 * 1024

const STATUS: Record<string, number> = { invalid: 400, forbidden: 403, not_found: 404, invalid_state: 409 }

export interface Api {
  /** Handles a request whose path is relative to the mount point (`/snapshot`, not `/api/v1/snapshot`). Returns false if it is not ours. */
  handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean>
  close(): void
}

function readBody(req: IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    let text = ''
    req.on('data', (chunk) => {
      text += chunk
      if (text.length > MAX_BODY) reject(new Error('body too large'))
    })
    req.on('end', () => resolve(text))
    req.on('error', reject)
  })
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}

/** `load` is called on the first request, so nothing runs until someone connects. */
export function createApi(load: () => Promise<Backend> | Backend): Api {
  const clients = new Set<ServerResponse>()
  const timers: NodeJS.Timeout[] = []
  let backend: Promise<Backend> | null = null

  const boot = () =>
    (backend ??= Promise.resolve(load()).then((b) => {
      timers.push(
        setInterval(() => b.step(STEP_MS / 1000), STEP_MS),
        setInterval(() => {
          const messages = b.poll()
          if (!messages.length) return
          const frame = messages.map((m) => `data: ${JSON.stringify(m)}\n\n`).join('')
          for (const res of clients) res.write(frame)
        }, PUBLISH_MS),
        // A comment line keeps proxies from closing a quiet stream.
        setInterval(() => {
          for (const res of clients) res.write(': keep-alive\n\n')
        }, HEARTBEAT_MS),
      )
      for (const t of timers) t.unref()
      return b
    }))

  return {
    async handle(req, res, path) {
      const route = `${req.method} ${path}`
      if (!['GET /snapshot', 'GET /stream', 'GET /health', 'POST /commands', 'POST /debug/drop'].includes(route)) return false
      try {
        const b = await boot()
        switch (route) {
          case 'GET /snapshot':
            json(res, 200, b.snapshot())
            break
          case 'GET /health':
            json(res, 200, { ok: true, clients: clients.size, seq: b.snapshot().seq })
            break
          case 'GET /stream':
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
            // `retry` tells the browser how long to wait before reconnecting.
            res.write('retry: 2000\n: connected\n\n')
            clients.add(res)
            req.on('close', () => clients.delete(res))
            break
          case 'POST /commands': {
            let command: unknown
            try {
              command = JSON.parse(await readBody(req))
            } catch {
              json(res, 400, { ok: false, reason: 'invalid' })
              break
            }
            const result = b.command(command)
            json(res, result.ok ? 200 : (STATUS[result.reason] ?? 400), result)
            break
          }
          case 'POST /debug/drop': {
            const dropped = clients.size
            for (const client of clients) client.end()
            clients.clear()
            json(res, 200, { dropped })
            break
          }
        }
      } catch (error) {
        if (!res.headersSent) json(res, 500, { ok: false, error: String(error) })
        else res.end()
      }
      return true
    },
    close() {
      for (const t of timers) clearInterval(t)
      for (const client of clients) client.end()
      clients.clear()
    },
  }
}
