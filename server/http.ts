import { createReadStream, existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import type { Api } from './api.ts'
import { resolveStatic, securityHeaders } from './static.ts'

/**
 * What the standalone reference server (`standalone.ts`) does with a request:
 * the API under `/api/v1`, and the built app from a folder if it was given one.
 * Kept apart from the process that listens, so it can be tested.
 */
export const BASE = '/api/v1'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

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

export function parseCors(value: string | undefined): Cors {
  const items = (value ?? '*').split(/[\s,]+/).filter(Boolean)
  return { any: items.length === 0 || items.includes('*'), origins: items.filter((item) => item !== '*') }
}

/** The CORS answer for a request from `origin`. */
export function corsHeaders(cors: Cors, origin: string | undefined): Record<string, string> {
  if (cors.any) return { 'Access-Control-Allow-Origin': '*' }
  // The answer depends on who asked, so a cache must not hand it to someone else.
  if (origin && cors.origins.includes(origin)) return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  return { Vary: 'Origin' }
}

export interface HandlerOptions {
  api: Api
  /** Absolute path of a folder of static files to serve as well, or null. */
  staticDir: string | null
  /** Who may frame the app, as a CSP source list. */
  frameAncestors?: string
  cors: Cors
}

/** Streams a file that `resolveStatic` chose. A file that cannot be read is an error answer, never an uncaught exception. */
function sendFile(file: string, headers: Record<string, string>, res: ServerResponse) {
  const stream = createReadStream(file)
  stream.once('open', () => {
    res.writeHead(200, headers)
    stream.pipe(res)
  })
  stream.once('error', (error: NodeJS.ErrnoException) => {
    console.error(`[waretrack] could not read ${file}: ${error.code ?? error.message}`)
    if (res.headersSent) return void res.destroy()
    const missing = error.code === 'ENOENT'
    res.writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain' })
    res.end(missing ? 'Not found' : 'Could not read the file')
  })
  // A client that goes away stops the read.
  res.once('close', () => stream.destroy())
}

export function createHandler({ api, staticDir, frameAncestors, cors }: HandlerOptions) {
  const route = async (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '/').split('?')[0]

    if (path === BASE || path.startsWith(`${BASE}/`)) {
      for (const [name, value] of Object.entries(corsHeaders(cors, req.headers.origin))) res.setHeader(name, value)
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' })
        res.end()
        return
      }
      if (await api.handle(req, res, path.slice(BASE.length))) return
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, reason: 'not_found' }))
      return
    }

    if (staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
      const { file, immutable } = resolveStatic(staticDir, path)
      if (existsSync(file)) {
        const headers: Record<string, string> = {
          'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
          'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
          ...securityHeaders({ html: extname(file) === '.html', frameAncestors }),
        }
        // The embedding SDK is meant to be imported by pages on other origins. Decided on the
        // file that is served, not on the path asked for: `/sdk/../x` is not part of the SDK.
        if (file.startsWith(join(staticDir, 'sdk') + sep)) headers['Access-Control-Allow-Origin'] = '*'
        if (req.method === 'HEAD') {
          res.writeHead(200, headers)
          res.end()
        } else sendFile(file, headers, res)
        return
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not found')
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await route(req, res)
    } catch (error) {
      // One request going wrong must not take the server down with it.
      console.error('[waretrack] a request failed', error)
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end('Internal error')
      } else res.destroy()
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
  return {
    port: Number(flag('port') ?? env.PORT) || 8787,
    // This machine only, unless asked: the server has no authentication.
    host: flag('host') ?? env.HOST ?? '127.0.0.1',
    staticDir: staticDir || null,
    frameAncestors: flag('frame-ancestors') ?? env.FRAME_ANCESTORS,
    cors: parseCors(env.CORS_ORIGIN),
  }
}
