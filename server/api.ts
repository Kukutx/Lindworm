import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'

/**
 * The HTTP face of the contract in `src/protocol/contract.ts`, independent of
 * what serves it: the Vite dev server (`mockApi.ts`) and the standalone
 * reference server (`standalone.ts`) both mount this.
 *
 *   GET  /api/v1/snapshot   full state
 *   GET  /api/v1/stream     server-sent events, one contract Message per event
 *   POST /api/v1/commands   an operator Command → CommandResult
 *                           200 accepted · 400 malformed · 403 not allowed · 404 no such entity · 409 not applicable now
 *                           (and, from this server only: 413 body too large · 415 body not JSON)
 *   GET  /api/v1/health     { ok, clients, seq }
 *
 * Reference server only, not part of the contract:
 *
 *   POST /api/v1/debug/drop   closes every open stream, to exercise reconnection
 *
 * Both POST routes refuse a request that a browser sends from a page on
 * another site (see `writeAllowed`).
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

export interface ApiOptions {
  /**
   * Origins of pages elsewhere that may send commands from a browser, such as
   * `https://erp.example.com`. Pages on this server's own origin always may.
   */
  trustedOrigins?: readonly string[]
}

export class BodyTooLarge extends Error {}

/**
 * Reads a request body of at most `limit` bytes. Past that it stops reading
 * and rejects with `BodyTooLarge`; the caller answers and then drops the
 * connection, so a client cannot make the server hold an unbounded body.
 */
export function readBody(req: IncomingMessage, limit = MAX_BODY) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer | string) => {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += buffer.length
      if (size > limit) {
        req.off('data', onData)
        req.pause()
        reject(new BodyTooLarge(`body over ${limit} bytes`))
        return
      }
      chunks.push(buffer)
    }
    req.on('data', onData)
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * Whether a request that changes something may go ahead, judged by where a
 * browser says it comes from. Any web page can make the browser of whoever is
 * viewing it send a request to a server that browser can reach (this one may
 * be on the viewer's own machine), so a page on another site must not be able
 * to operate the yard that way. The browser marks every request with
 * `Sec-Fetch-Site`, and older browsers with `Origin`; neither can be forged by
 * a page.
 *
 * Programs that are not browsers send neither and are let through: this keeps
 * out other web pages, not callers that can reach the port. Only
 * authentication, which a production backend adds, does that.
 *
 * Over plain HTTP to a host that is not this machine, browsers send `Origin`
 * alone, and it is compared with the host the page asked for. A reverse proxy
 * that rewrites `Host` passes that on as `X-Forwarded-Host`; a page on another
 * site cannot add that header, because the preflight allows only
 * `Content-Type`.
 */
export function writeAllowed(headers: IncomingHttpHeaders, trustedOrigins: readonly string[] = []): boolean {
  const origin = headers.origin
  if (typeof origin === 'string' && trustedOrigins.includes(origin)) return true
  const site = headers['sec-fetch-site']
  if (typeof site === 'string') return site === 'same-origin' || site === 'none'
  if (typeof origin !== 'string') return true
  // No Sec-Fetch-Site (an older browser, or plain HTTP): the page's host has to be the one it is talking to.
  const forwarded = headers['x-forwarded-host']
  const asked = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') || headers.host
  if (typeof asked !== 'string') return false
  try {
    // Both read as URLs of the page's scheme, so `yard.internal:80` and `yard.internal` are one host.
    const page = new URL(origin)
    return page.host === new URL(`${page.protocol}//${asked}`).host
  } catch {
    return false
  }
}

/** A command arrives as JSON. Anything else is also what a page can send without the browser asking this server first. */
const isJson = (type: string | undefined) => (type ?? '').split(';')[0].trim().toLowerCase() === 'application/json'

function json(res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(value))
}

/** Answers a request whose body is left unread, and closes the connection rather than read the rest of it. */
function refuse(req: IncomingMessage, res: ServerResponse, status: number, reason: string) {
  json(res, status, { ok: false, reason }, { Connection: 'close' })
  res.on('finish', () => req.destroy())
}

/** `load` is called on the first request, so nothing runs until someone connects. */
export function createApi(load: () => Promise<Backend> | Backend, options: ApiOptions = {}): Api {
  const trusted = options.trustedOrigins ?? []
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
      if (req.method === 'POST' && !writeAllowed(req.headers, trusted)) {
        refuse(req, res, 403, 'forbidden')
        return true
      }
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
            if (!isJson(req.headers['content-type'])) {
              refuse(req, res, 415, 'invalid')
              break
            }
            let command: unknown
            try {
              command = JSON.parse(await readBody(req))
            } catch (error) {
              if (error instanceof BodyTooLarge) refuse(req, res, 413, 'invalid')
              else json(res, 400, { ok: false, reason: 'invalid' })
              break
            }
            const result = b.command(command)
            json(res, result.ok ? 200 : Object.hasOwn(STATUS, result.reason) ? STATUS[result.reason] : 400, result)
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
        // The details are for whoever runs the server, not for the caller.
        console.error('[waretrack] an API request failed', error)
        if (!res.headersSent) json(res, 500, { ok: false, error: 'internal error' })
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
