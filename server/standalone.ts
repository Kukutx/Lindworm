import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { createMockBackend } from '../src/domains/warehouse/backend/mockBackend.ts'
import { createApi } from './api.ts'
import { BASE, createHandler, isLoopback, serverOptions } from './http.ts'
import { securityHeaders } from './static.ts'

/**
 * The reference backend as its own process, with no Vite involved:
 *
 *   npm run api          the API alone on :8787
 *   npm run serve        the API plus the built app from dist/, one origin
 *
 * Options, as flags or environment variables:
 *
 *   --port, PORT          port to listen on (default 8787)
 *   --host, WARETRACK_HOST
 *                         address to listen on (default 127.0.0.1, this machine only;
 *                         0.0.0.0 or :: to accept connections from other machines)
 *   --allowed-hosts, ALLOWED_HOSTS
 *                         host names it answers to besides localhost and IP addresses,
 *                         such as the public name a proxy passes on; `.example.com` for
 *                         a domain and the names under it; `*` for any (default: none)
 *   --static, STATIC_DIR  folder of static files to serve as well (default: none)
 *   --frame-ancestors, FRAME_ANCESTORS
 *                         who may frame the app, as a CSP source list, for example
 *                         "'self' https://erp.example.com" (default: anyone)
 *   CORS_ORIGIN   who may read the API from a page on another origin: `*` (the
 *                 default, since this server holds no credentials and no real
 *                 data) or a list of origins. Commands from a page on another
 *                 origin are accepted only from origins named in the list.
 *
 * It is a stand-in to develop and demonstrate against. A production backend
 * implements the same routes over its own records and adds authentication.
 */
const options = serverOptions(process.argv, process.env)
const { port: PORT, host: HOST, frameAncestors: FRAME_ANCESTORS, cors, allowedHosts } = options
const STATIC_DIR = options.staticDir ? resolve(options.staticDir) : null

const api = createApi(createMockBackend, { trustedOrigins: cors.origins })
const server = createServer(createHandler({ api, staticDir: STATIC_DIR, frameAncestors: FRAME_ANCESTORS, cors, allowedHosts }))

server.listen(PORT, HOST, () => {
  const local = isLoopback(HOST)
  // A wildcard address is not somewhere to point a browser at; this machine is one of the places it answers.
  const shown = local || HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST.includes(':') ? `[${HOST}]` : HOST
  console.log(`WareTrack reference backend on http://${shown}:${PORT}${BASE}`)
  console.log(local ? 'Reachable from this machine only; start with --host 0.0.0.0 to accept other machines.' : `Listening on ${HOST}: other machines can reach it, and it has no authentication (see SECURITY.md).`)
  if (allowedHosts !== 'any') console.log(`Answers to localhost and IP addresses${allowedHosts.length ? ` and ${allowedHosts.join(', ')}` : ''}; to reach it by another name, add the name to ALLOWED_HOSTS.`)
  if (STATIC_DIR) console.log(`Serving ${STATIC_DIR} — open http://${shown}:${PORT}/?source=live`)
  const policy = securityHeaders({ html: true, frameAncestors: FRAME_ANCESTORS })['Content-Security-Policy']
  if (policy) console.log(`Framing: ${policy}${FRAME_ANCESTORS && policy.endsWith("'none'") && !/'none'/.test(FRAME_ANCESTORS) ? '  (the list given could not be read, so nobody may frame the app)' : ''}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    api.close()
    server.close(() => process.exit(0))
  })
}
