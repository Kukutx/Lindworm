/**
 * The HTTP face of a backend, independent of what serves it: it takes a `Request` and gives a `Response`, as the web's
 * own standard has them, and imports nothing of any runtime. So the same code answers in Node (`node.ts` puts it behind
 * `node:http`, for the Vite dev server and for `standalone.ts`), Deno, Bun or a worker (`portable.ts`).
 *
 * The warehouse's contract is version 1 (`src/domains/warehouse/protocol/contract.ts`), that of a modelled twin version 2
 * (`src/twin/protocol.ts`), under `/api/v2/{model}`; the routes are the same.
 *
 *   GET  /api/v1/snapshot   full state
 *   GET  /api/v1/stream     server-sent events, one contract Message per event
 *   POST /api/v1/commands   an operator Command → CommandResult
 *                           200 accepted · 400 malformed · 403 not allowed · 404 no such entity · 409 not applicable now
 *                           (from a gateway also 503: what carries commands out could not be reached)
 *                           (and, from this server only: 413 body too large · 415 body not JSON)
 *   GET  /api/v1/health     { ok, clients, seq }
 *
 * A gateway (`twin.ts`) has five more:
 *
 *   GET  /overview    figures, counts, alerts and the latest events, worked out: for a program without a view
 *   GET  /things      what is known of each thing (`?type=`, `?place=`, `?status=`)
 *   GET  /map         it from above, as shapes to draw (`?place=`; `?thing=` adds what is known of that one)
 *   POST /telemetry   reports of what is measured (`?mapping=` names the settings that read them) → { ok, taken, refused }
 *   GET  /history     what it has kept, as a recording the view can play
 *
 * Reference server only, not part of the contract:
 *
 *   POST /api/v1/debug/drop   closes every open stream, to exercise reconnection
 *
 * The POST routes refuse a request that a browser sends from a page on
 * another site (see `writeAllowed`).
 */
import { personOf, type PeopleSettings, type Person } from './people.ts'

export interface Backend {
  step(dt: number): void
  /** `who` asks, where the backend has `people`: null for nobody it knows. */
  snapshot(who?: Person | null): { seq: number }
  poll(): unknown[]
  command(c: unknown, who?: Person | null): Answer | Promise<Answer>
  /** How a request says who is asking, for a backend that wants to know. */
  people?: PeopleSettings
  /** Takes in reports from outside: how many it took, and what is wrong with the others. */
  ingest?(body: unknown, mapping: string | null): { taken: number; refused: string[] }
  /** What it has kept, as the JSON of a recording's file, in parts. */
  history?(): Iterable<string>
  overview?(who?: Person | null): unknown
  things?(asked: { type?: string; place?: string; status?: string }): unknown
  map?(asked: { place?: string; thing?: string }): unknown
  /** The number of the last message, where that is less work than a snapshot. */
  seq?(): number
  /** More for `/health`. */
  health?(): Record<string, unknown>
}
type Answer = { ok: true } | { ok: false; reason: string }

const STEP_MS = 100
const PUBLISH_MS = 250
const HEARTBEAT_MS = 15_000
const MAX_BODY = 16 * 1024
/** A report may be of a whole plant at once. */
const MAX_TELEMETRY = 2 * 1024 * 1024
/**
 * Bytes that may wait for a reader who takes them slower than they come. Past it the stream is ended: the view opens it
 * again and takes the state as it is by then, which is less than all that led to it, and the server keeps nothing more.
 */
const MAX_WAITING = 8 * 1024 * 1024
/** Bytes of a history sent at a time. */
const PART = 64 * 1024

const STATUS: Record<string, number> = { invalid: 400, forbidden: 403, not_found: 404, invalid_state: 409, unavailable: 503 }

/** What is known of a caller beside the request. */
export interface Caller {
  /** The address it called from. */
  address?: string
}

export interface Api {
  /** Answers a request whose path is relative to the mount point (`/snapshot`, not `/api/v1/snapshot`). Null if it is not ours. */
  fetch(request: Request, path: string, from?: Caller): Promise<Response | null>
  /** Starts the backend without waiting for someone to connect. */
  start(): Promise<unknown>
  close(): void
}

export interface ApiOptions {
  /**
   * Origins of pages elsewhere that may send commands from a browser, such as
   * `https://erp.example.com`. Pages on this server's own origin always may.
   */
  trustedOrigins?: readonly string[]
  /** What a program has to show (`Authorization: Bearer …`) to send telemetry; without one only this machine may, and nobody where the backend has `people`. */
  ingestToken?: string
  /**
   * What a proxy has to show (`X-Lindworm-Proxy: …`) to be believed when it says who is asking; without one, only a proxy on this
   * machine is.
   */
  proxyToken?: string
}

export class BodyTooLarge extends Error {}

/**
 * Reads a request body of at most `limit` bytes. Past that it stops reading and rejects with `BodyTooLarge`, so a client
 * cannot make the server hold an unbounded body.
 */
export async function readBody(body: ReadableStream<Uint8Array> | null, limit = MAX_BODY): Promise<string> {
  if (!body) return ''
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > limit) {
      void reader.cancel().catch(() => {})
      throw new BodyTooLarge(`body over ${limit} bytes`)
    }
    text += decoder.decode(value, { stream: true })
  }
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
export function writeAllowed(sent: ConstructorParameters<typeof Headers>[0], trustedOrigins: readonly string[] = []): boolean {
  const headers = new Headers(sent)
  const origin = headers.get('origin')
  if (origin !== null && trustedOrigins.includes(origin)) return true
  const site = headers.get('sec-fetch-site')
  if (site !== null) return site === 'same-origin' || site === 'none'
  if (origin === null) return true
  // No Sec-Fetch-Site (an older browser, or plain HTTP): the page's host has to be the one it is talking to.
  const asked = headers.get('x-forwarded-host')?.split(',')[0].trim() || headers.get('host')
  if (!asked) return false
  try {
    // Both read as URLs of the page's scheme, so `yard.internal:80` and `yard.internal` are one host.
    const page = new URL(origin)
    return page.host === new URL(`${page.protocol}//${asked}`).host
  } catch {
    return false
  }
}

const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** Whether telemetry may come from here: from whoever has the token, or from this machine where there is none. */
export const ingestAllowed = (headers: Headers, from: Caller, token: string | undefined): Promise<boolean> => believed(from, headers.get('authorization'), token && `Bearer ${token}`)

/** Whether a caller shows what it has to, or calls from this machine where there is nothing to show. */
async function believed({ address = '' }: Caller, shown: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret) return /^(::1$|(::ffff:)?127\.)/.test(address)
  const [given, wanted] = await Promise.all([digest(shown ?? ''), digest(secret)])
  // Compared by their digests, which are as long as each other, in a time that says nothing of where they differ.
  let differs = 0
  for (let i = 0; i < wanted.length; i++) differs |= given[i] ^ wanted[i]
  return differs === 0
}

/** A command arrives as JSON. Anything else is also what a page can send without the browser asking this server first. */
const isJson = (type: string | null) => (type ?? '').split(';')[0].trim().toLowerCase() === 'application/json'

const json = (status: number, value: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })

/** Answers a request whose body is left unread, and has the connection closed rather than read the rest of it. */
const refuse = (status: number, reason: string) => json(status, { ok: false, reason }, { Connection: 'close' })

/** The JSON a request carries; the answer that there is none in it, where there is none. */
async function read(request: Request, limit: number): Promise<{ value: unknown } | { no: Response }> {
  if (!isJson(request.headers.get('content-type'))) return { no: refuse(415, 'invalid') }
  try {
    return { value: JSON.parse(await readBody(request.body, limit)) }
  } catch (error) {
    return { no: error instanceof BodyTooLarge ? refuse(413, 'invalid') : json(400, { ok: false, reason: 'invalid' }) }
  }
}

/** Text that is made as it is read, in parts of a size worth sending. */
function streamed(parts: Iterable<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  const from = parts[Symbol.iterator]()
  return new ReadableStream({
    pull(controller) {
      let text = ''
      while (text.length < PART) {
        const { done, value } = from.next()
        if (done) {
          if (text) controller.enqueue(encoder.encode(text))
          return controller.close()
        }
        text += value
      }
      controller.enqueue(encoder.encode(text))
    },
  })
}

const ROUTES = ['GET /snapshot', 'GET /stream', 'GET /health', 'GET /history', 'GET /overview', 'GET /things', 'GET /map', 'POST /commands', 'POST /telemetry', 'POST /debug/drop']

/** `load` is called on the first request, so nothing runs until someone connects. */
export function createApi(load: () => Promise<Backend> | Backend, options: ApiOptions = {}): Api {
  // Whoever sets it means a token to be asked for: without one, whatever passes callers on from this machine is believed.
  if (options.proxyToken !== undefined && !options.proxyToken.trim()) throw new Error('the token for the proxy is set and empty')
  const trusted = options.trustedOrigins ?? []
  const encoder = new TextEncoder()
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>()
  const timers: ReturnType<typeof setInterval>[] = []
  let backend: Promise<Backend> | null = null

  /** The same bytes to everyone, made once. */
  const publish = (text: string) => {
    if (!clients.size) return
    const bytes = encoder.encode(text)
    for (const client of clients) {
      if ((client.desiredSize ?? 0) > 0) client.enqueue(bytes)
      else drop(client)
    }
  }
  const drop = (client: ReadableStreamDefaultController<Uint8Array>) => {
    clients.delete(client)
    client.close()
  }

  const boot = () =>
    (backend ??= Promise.resolve(load()).then((b) => {
      timers.push(
        setInterval(() => b.step(STEP_MS / 1000), STEP_MS),
        setInterval(() => {
          const messages = b.poll()
          if (messages.length) publish(messages.map((m) => `data: ${JSON.stringify(m)}\n\n`).join(''))
        }, PUBLISH_MS),
        // A comment line keeps proxies from closing a quiet stream.
        setInterval(() => publish(': keep-alive\n\n'), HEARTBEAT_MS),
      )
      // Where the runtime tells a timer that is only company from one that is work, these are company.
      for (const t of timers) (t as { unref?: () => void }).unref?.()
      return b
    }))

  function stream() {
    let mine: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          mine = controller
          // `retry` tells the browser how long to wait before reconnecting.
          controller.enqueue(encoder.encode('retry: 2000\n: connected\n\n'))
          clients.add(controller)
        },
        cancel: () => void clients.delete(mine),
      },
      new ByteLengthQueuingStrategy({ highWaterMark: MAX_WAITING }),
    )
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } })
  }

  let warned = false
  /** Who is asking: null for nobody known, undefined where the backend does not ask. */
  async function whoAsks({ people }: Backend, { headers }: Request, from: Caller): Promise<Person | null | undefined> {
    if (!people) return undefined
    const person = personOf(headers, people)
    if (!person || (await believed(from, headers.get('x-lindworm-proxy'), options.proxyToken))) return person
    // Once: it is either a proxy not set up yet, or somebody trying.
    if (!warned) console.warn(`[lindworm] a request says in ${people.header} who is asking and is not believed: ${options.proxyToken ? 'its X-Lindworm-Proxy is not LINDWORM_PROXY_TOKEN' : 'it comes from another machine, and LINDWORM_PROXY_TOKEN is not set'}`)
    warned = true
    return null
  }

  async function answer(b: Backend, route: string, request: Request, from: Caller): Promise<Response | null> {
    const asked = () => new URL(request.url).searchParams
    switch (route) {
      case 'GET /snapshot':
        return json(200, b.snapshot(await whoAsks(b, request, from)))
      case 'GET /health':
        return json(200, { ok: true, clients: clients.size, seq: b.seq?.() ?? b.snapshot().seq, ...b.health?.() })
      case 'GET /stream':
        return stream()
      case 'GET /history':
        return b.history ? new Response(streamed(b.history()), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : null
      case 'GET /overview':
        return b.overview ? json(200, b.overview(await whoAsks(b, request, from))) : null
      case 'GET /things': {
        if (!b.things) return null
        const by = asked()
        return json(200, b.things({ type: by.get('type') ?? undefined, place: by.get('place') ?? undefined, status: by.get('status') ?? undefined }))
      }
      case 'GET /map':
        return b.map ? json(200, b.map({ place: asked().get('place') ?? undefined, thing: asked().get('thing') ?? undefined })) : null
      case 'POST /telemetry': {
        if (!b.ingest) return null
        // Behind a proxy on this machine everybody calls from here, and who can say how things are can say what a command goes by.
        if (b.people && !options.ingestToken) return refuse(401, 'unauthorized')
        if (!(await ingestAllowed(request.headers, from, options.ingestToken))) return refuse(401, 'unauthorized')
        const body = await read(request, MAX_TELEMETRY)
        if ('no' in body) return body.no
        const { taken, refused } = b.ingest(body.value, asked().get('mapping'))
        return json(refused.length && !taken ? 400 : 200, { ok: !refused.length, taken, ...(refused.length ? { refused } : {}) })
      }
      case 'POST /commands': {
        const command = await read(request, MAX_BODY)
        if ('no' in command) return command.no
        const result = await b.command(command.value, await whoAsks(b, request, from))
        return json(result.ok ? 200 : Object.hasOwn(STATUS, result.reason) ? STATUS[result.reason] : 400, result)
      }
      case 'POST /debug/drop': {
        const dropped = clients.size
        for (const client of clients) drop(client)
        return json(200, { dropped })
      }
    }
    return null
  }

  return {
    start: boot,
    async fetch(request, path, from = {}) {
      const route = `${request.method} ${path}`
      if (!ROUTES.includes(route)) return null
      if (request.method === 'POST' && !writeAllowed(request.headers, trusted)) return refuse(403, 'forbidden')
      try {
        return await answer(await boot(), route, request, from)
      } catch (error) {
        // The details are for whoever runs the server, not for the caller.
        console.error('[lindworm] an API request failed', error)
        return json(500, { ok: false, error: 'internal error' })
      }
    },
    close() {
      for (const t of timers) clearInterval(t)
      for (const client of clients) drop(client)
    },
  }
}
