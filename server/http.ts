import type { Api, Caller } from './api.ts'

/**
 * What the standalone server (`standalone.ts`) does with a request: the warehouse's API under `/api/v1`, that of each
 * modelled twin under `/api/v2/{model}`, and the built app from a folder if it was given one.
 * Kept apart from the process that listens, so it can be tested; and of no runtime in particular, like `api.ts`.
 */
export const BASE = '/api/v1'
export const TWINS = '/api/v2'

/**
 * `CORS_ORIGIN` read: `*` (the default) lets a page anywhere read the API, a
 * list of origins (comma or space separated) only those pages. Either way a
 * page on another origin can send commands only when it is named here; `*`
 * alone never grants that (see `writeAllowed` in `api.ts`).
 */
export interface Cors {
  any: boolean
  origins: string[]
}

export function parseCors(value: string | undefined, warn: (message: string) => void = console.warn): Cors {
  const items = (value ?? '*').split(/[\s,]+/).filter(Boolean)
  const origins: string[] = []
  for (const item of items) {
    if (item === '*') continue
    // Written the way a browser sends it: `https://ERP.example.com/` is `https://erp.example.com`.
    const origin = originOf(item)
    if (origin) origins.push(origin)
    else warn(`[waretrack] CORS_ORIGIN: "${item}" is not an origin such as https://erp.example.com, so it is ignored`)
  }
  return { any: items.length === 0 || items.includes('*'), origins: [...new Set(origins)] }
}

function originOf(value: string): string | null {
  try {
    const url = new URL(value)
    return /^https?:$/.test(url.protocol) && url.origin !== 'null' ? url.origin : null
  } catch {
    return null
  }
}

/** The CORS answer for a request from `origin`. */
export function corsHeaders(cors: Cors, origin: string | null | undefined): Record<string, string> {
  if (cors.any) return { 'Access-Control-Allow-Origin': '*' }
  // The answer depends on who asked, so a cache must not hand it to someone else.
  if (origin && cors.origins.includes(origin)) return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  return { Vary: 'Origin' }
}

export interface HandlerOptions {
  /** The warehouse's; none where only models are served. */
  api: Api | null
  /** Those of the modelled twins, by the model's id. */
  twins?: ReadonlyMap<string, Api>
  /** Files to serve as well (`static.ts`): the answer to a path, or null where there is none. */
  files?: (method: string, path: string) => Promise<Response | null> | Response | null
  cors: Cors
  /**
   * Host names the server answers to besides this machine's own names and
   * any IP address, or `'any'`. See `hostAllowed`.
   */
  allowedHosts?: readonly string[] | 'any'
}

/** The host name in a `Host` value, as a URL reads it, without a trailing dot; null if it is not just a host and port. */
function hostName(host: string): string | null {
  try {
    const url = new URL(`http://${host}`)
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
    return url.hostname.replace(/\.$/, '')
  } catch {
    return null
  }
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

/**
 * Whether a request names a host this server answers to. Any page open in a
 * browser that can reach the server can send it requests: a site that points
 * its own name at the server's address ("DNS rebinding") would be the same
 * origin as the server and get past every other check. Its requests carry
 * that site's name, so only this machine's names (`localhost`, `*.localhost`),
 * IP addresses (which a rebinding site cannot use) and the names a deployment
 * lists are answered. A client that sends no `Host` is not a browser.
 */
export function hostAllowed(host: string | undefined, allowed: readonly string[] | 'any' = 'any'): boolean {
  if (allowed === 'any' || host === undefined) return true
  const name = hostName(host)
  if (name === null || name === '') return false
  if (name === 'localhost' || name.endsWith('.localhost') || IPV4.test(name) || name.startsWith('[')) return true
  // `.example.com` names the domain and every name under it.
  return allowed.some((entry) => (entry.startsWith('.') ? name === entry.slice(1) || name.endsWith(entry) : name === entry))
}

/** The names a request was sent to: `Host`, and each host a proxy says it passed on in `X-Forwarded-Host`. */
export function requestedHosts(headers: Headers): (string | undefined)[] {
  const list = (headers.get('x-forwarded-host') ?? '').split(',').map((h) => h.trim()).filter(Boolean)
  return [headers.get('host') ?? undefined, ...list]
}

/**
 * `ALLOWED_HOSTS` read: names (a port is ignored), comma or space separated;
 * `.example.com` or `*.example.com` for a domain and every name under it;
 * `*` for any.
 */
// A host name once read: dot-separated labels (Docker service names may have `_`), or an IPv6 address in brackets.
const NAME = /^(?:\[[0-9a-f:.]+\]|[a-z0-9_-]+(?:\.[a-z0-9_-]+)*)$/

export function parseHosts(value: string | undefined, warn: (message: string) => void = console.warn): readonly string[] | 'any' {
  const items = (value ?? '').split(/[\s,]+/).filter(Boolean)
  if (items.includes('*')) return 'any'
  const names: string[] = []
  for (const item of items) {
    const domain = item.startsWith('*.') ? item.slice(1) : item
    // `@x` would read as the name x after an empty user name; `*.*.x`, `..x`, `*x` or `*.10.0.0.1` (an address
    // has no names under it) could never match a name.
    const under = domain.startsWith('.')
    const name = item.includes('@') ? null : hostName(under ? domain.slice(1) : domain)
    const address = !!name && (name.startsWith('[') || /^[\d.]+$/.test(name))
    if (name && NAME.test(name) && !(under && address)) names.push(under ? `.${name}` : name)
    else warn(`[waretrack] ALLOWED_HOSTS: "${item}" is not a host name, so it is ignored`)
  }
  return names
}

/** A host name as it can be shown: quoted, cut to 100 characters (and said so), and nothing but printable ASCII. */
export function showHost(host: string): string {
  // JSON escapes only the C0 controls; a terminal may also act on C1 controls and the like.
  const quoted = JSON.stringify(host.slice(0, 100)).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return host.length > 100 ? `${quoted} (the first 100 of its ${host.length} characters)` : quoted
}

/** Logs a refused host name, each once an hour and at most fifty an hour. */
export function noteRefused(log: { names: Set<string>; since: number; full: boolean }, host: string, now = Date.now(), warn: (message: string) => void = console.warn) {
  // An hour on, or a clock set back, starts the log afresh.
  if (now < log.since || now - log.since >= 3_600_000) Object.assign(log, { since: now, full: false }).names.clear()
  const name = showHost(host)
  if (log.names.has(name)) return
  if (log.names.size >= 50) {
    if (!log.full) warn('[waretrack] more host names were refused this hour; they are not logged until the hour is up')
    log.full = true
    return
  }
  log.names.add(name)
  warn(`[waretrack] refused a request for the host name ${name}: to serve it, add it to ALLOWED_HOSTS (or --allowed-hosts)`)
}

const plain = (status: number, text: string, headers: Record<string, string> = {}) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } })
const said = (status: number, value: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } })

export function createHandler({ api, twins = new Map(), files, cors, allowedHosts = 'any' }: HandlerOptions) {
  // Each refused name is logged once an hour, so an operator sees which name to allow. A flood of names can
  // fill the hour's fifty, and a line then says so; the refused page names its host either way.
  const refused = { names: new Set<string>(), since: 0, full: false }
  /** Which API a path is of, and the path within it; null for one that is of none. */
  const apiOf = (path: string): { api: Api | null; rest: string } | null => {
    if (path === BASE || path.startsWith(`${BASE}/`)) return { api, rest: path.slice(BASE.length) }
    if (path !== TWINS && !path.startsWith(`${TWINS}/`)) return null
    const [, id = '', ...rest] = path.slice(TWINS.length).split('/')
    return { api: twins.get(id) ?? null, rest: `/${rest.join('/')}` }
  }
  const route = async (request: Request, from: Caller): Promise<Response> => {
    const { pathname: path } = new URL(request.url)
    const { headers, method } = request
    const asked = apiOf(path)

    // Every name it was sent to: behind a proxy the browser's own is in X-Forwarded-Host.
    const host = requestedHosts(headers).find((value) => !hostAllowed(value, allowedHosts))
    if (host !== undefined) {
      noteRefused(refused, host)
      // An API caller gets the protocol's refusal, readable where CORS allows, instead of a page of text.
      if (asked) return said(403, { ok: false, reason: 'forbidden' }, { 'Cache-Control': 'no-store', ...corsHeaders(cors, headers.get('origin')) })
      return plain(403, `This server does not answer to the host name ${showHost(host)}. To serve it under that name, add the name to ALLOWED_HOSTS (or --allowed-hosts).`, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    }

    if (asked) {
      const readable = corsHeaders(cors, headers.get('origin'))
      if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...readable, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' } })
      const answer = (await asked.api?.fetch(request, asked.rest, from)) ?? said(404, { ok: false, reason: 'not_found' })
      for (const [name, value] of Object.entries(readable)) answer.headers.set(name, value)
      return answer
    }

    return (files && (method === 'GET' || method === 'HEAD') && (await files(method, path))) || plain(404, 'Not found')
  }

  return async (request: Request, from: Caller = {}): Promise<Response> => {
    try {
      return await route(request, from)
    } catch (error) {
      // One request going wrong must not take the server down with it.
      console.error('[waretrack] a request failed', error)
      return plain(500, 'Internal error')
    }
  }
}

/** Addresses that only this machine can reach. */
export const isLoopback = (host: string) => host === 'localhost' || host === '::1' || /^127\./.test(host)

/** The standalone server's settings, from its command line and environment (see `standalone.ts`). */
export function serverOptions(argv: readonly string[], env: Record<string, string | undefined>) {
  const flag = (name: string) => {
    const i = argv.indexOf(`--${name}`)
    return i > 0 ? argv[i + 1] : undefined
  }
  const staticDir = flag('static') ?? env.STATIC_DIR
  // This machine only, unless asked: the server has no authentication. Not `HOST`, which some
  // shells and CI images set to the machine's own name for other reasons.
  const host = flag('host') || env.WARETRACK_HOST || '127.0.0.1'
  const flags = (name: string) => argv.flatMap((word, i) => (i > 0 && word === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []))
  const twins = flags('twin').length ? flags('twin') : (env.WARETRACK_TWINS ?? '').split(',')
  const hosts = flag('allowed-hosts') ?? env.ALLOWED_HOSTS
  return {
    port: Number(flag('port') ?? env.PORT) || 8787,
    host,
    staticDir: staticDir || null,
    /** Models to serve: a name, or a file. */
    twins: twins.map((t) => t.trim()).filter(Boolean),
    /** Modules with more kinds of connector. */
    plugins: (flags('plugin').length ? flags('plugin') : (env.WARETRACK_PLUGINS ?? '').split(',')).map((p) => p.trim()).filter(Boolean),
    dataDir: (flag('data') ?? env.WARETRACK_DATA) || null,
    ingestToken: env.WARETRACK_INGEST_TOKEN || undefined,
    frameAncestors: flag('frame-ancestors') ?? env.FRAME_ANCESTORS,
    cors: parseCors(env.CORS_ORIGIN),
    // This machine's names and IP addresses, wherever it listens, unless told more. Published only on
    // 127.0.0.1 (as the Docker image is advised to be), a rebinding site would otherwise still get in.
    allowedHosts: parseHosts(hosts),
  }
}
