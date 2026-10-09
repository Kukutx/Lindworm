import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { createMockBackend } from '../src/backend/mockBackend.ts'
import { createApi } from './api.ts'

/**
 * The reference backend as its own process, with no Vite involved:
 *
 *   npm run api          the API alone on :8787
 *   npm run serve        the API plus the built app from dist/, one origin
 *
 * Options, as flags or environment variables:
 *
 *   --port, PORT          port to listen on (default 8787)
 *   --static, STATIC_DIR  folder of static files to serve as well (default: none)
 *   CORS_ORIGIN   value of Access-Control-Allow-Origin (default `*`, since
 *                 this server holds no credentials and no real data)
 *
 * It is a stand-in to develop and demonstrate against. A production backend
 * implements the same routes over its own records and adds authentication.
 */
const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}
const PORT = Number(flag('port') ?? process.env.PORT) || 8787
const staticDir = flag('static') ?? process.env.STATIC_DIR
const STATIC_DIR = staticDir ? resolve(staticDir) : null
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*'
const BASE = '/api/v1'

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

const api = createApi(createMockBackend)

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]

  if (path === BASE || path.startsWith(`${BASE}/`)) {
    res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN)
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

  if (STATIC_DIR && (req.method === 'GET' || req.method === 'HEAD')) {
    // Resolve inside STATIC_DIR only; anything that is not a file falls back to the app shell.
    const wanted = normalize(join(STATIC_DIR, decodeURIComponent(path)))
    const file = wanted.startsWith(STATIC_DIR) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(STATIC_DIR, 'index.html')
    if (existsSync(file)) {
      const hashed = file.includes(`${join(STATIC_DIR, 'assets')}`)
      res.writeHead(200, {
        'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      if (req.method === 'HEAD') res.end()
      else createReadStream(file).pipe(res)
      return
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' })
  res.end('Not found')
})

server.listen(PORT, () => {
  console.log(`WareTrack reference backend on http://localhost:${PORT}${BASE}`)
  if (STATIC_DIR) console.log(`Serving ${STATIC_DIR} — open http://localhost:${PORT}/?source=live`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    api.close()
    server.close(() => process.exit(0))
  })
}
