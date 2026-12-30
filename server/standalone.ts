import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createMockBackend } from '../src/domains/warehouse/backend/mockBackend.ts'
import { createApi, type Api } from './api.ts'
import { BASE, createHandler, isLoopback, serverOptions, TWINS } from './http.ts'
import { fileJournal } from './journal.ts'
import { listener } from './node.ts'
import { securityHeaders, staticFiles } from './static.ts'
import type { SourceKind } from './sources.ts'
import { createGateway, type Gateway } from './twin.ts'
import { readTwin } from './twins.ts'

/**
 * The backend as its own process, with no Vite involved. It is two things: a stand-in for a warehouse's own system, to
 * develop and demonstrate against, and a gateway that connects a modelled twin to the systems that know how things are.
 *
 *   npm run api          the API alone on :8787
 *   npm run serve        the API plus the built app from dist/, one origin
 *   npm run api -- --twin plant.json
 *                        and a gateway for a model at /api/v2/{model}
 *
 * Options, as flags or environment variables:
 *
 *   --port, PORT          port to listen on (default 8787)
 *   --host, LINDWORM_HOST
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
 *   --twin, LINDWORM_TWINS
 *                         a model to serve: one of the build's own by name (`factory`), a model file, or a file of settings that
 *                         names a model and what to connect it to (docs/MODELS.md). The flag may be given several
 *                         times; the variable takes a list with commas.
 *   --plugin, LINDWORM_PLUGINS
 *                         a module of your own with more kinds of connector (`export const sources`, docs/MODELS.md).
 *                         It runs with all this process may do. The flag may be given several times.
 *   --data, LINDWORM_DATA
 *                         folder where a gateway keeps what it was told, to find it again after a restart
 *   LINDWORM_INGEST_TOKEN
 *                         what a program has to show to send telemetry (`Authorization: Bearer …`). Without it
 *                         only programs on this machine may.
 *   LINDWORM_PROXY_TOKEN
 *                         what a proxy has to show (`X-Lindworm-Proxy: …`) to be believed when it says who is asking
 *                         (`people` in a gateway's settings, docs/MODELS.md). Without it only one on this machine is.
 *   CORS_ORIGIN   who may read the API from a page on another origin: `*` (the
 *                 default, since this server holds no credentials and no real
 *                 data) or a list of origins. Commands from a page on another
 *                 origin are accepted only from origins named in the list.
 *
 * It signs nobody in: whoever can reach it can read it and, unless a gateway's settings say who may, send commands. Put a
 * proxy that signs people in before it (SECURITY.md).
 */
const options = serverOptions(process.argv, process.env)
const { port: PORT, host: HOST, frameAncestors: FRAME_ANCESTORS, cors, allowedHosts, ingestToken, proxyToken } = options
if (proxyToken !== undefined && !proxyToken.trim()) {
  // Whoever sets it means a token to be asked for: without one, any proxy on this machine would be believed.
  console.error('[lindworm] LINDWORM_PROXY_TOKEN is set and empty: give it a value, or leave it out')
  process.exit(1)
}
const STATIC_DIR = options.staticDir ? resolve(options.staticDir) : null

const api = createApi(createMockBackend, { trustedOrigins: cors.origins })
const twins = new Map<string, Api>()
const gateways: Gateway[] = []
const sources: Record<string, SourceKind> = {}
for (const file of options.plugins) {
  try {
    const plugin = (await import(/* @vite-ignore */ pathToFileURL(resolve(file)).href)) as { sources?: Record<string, SourceKind> }
    if (!plugin.sources || typeof plugin.sources !== 'object') throw new Error('it exports no "sources"')
    Object.assign(sources, plugin.sources)
  } catch (error) {
    console.error(`[lindworm] --plugin ${file}: ${(error as Error).message}`)
    process.exit(1)
  }
}
for (const which of options.twins) {
  try {
    const { model, settings } = await readTwin(which, sources)
    if (twins.has(model.id)) throw new Error(`there are two models with the id "${model.id}"`)
    const days = Math.ceil((settings.history?.keep ?? 1440) / 1440)
    const gateway = createGateway({ ...settings, model, sources, env: process.env, journal: options.dataDir ? fileJournal(resolve(options.dataDir), model.id, days) : undefined })
    gateways.push(gateway)
    const own = createApi(() => gateway, { trustedOrigins: cors.origins, ingestToken, proxyToken })
    twins.set(model.id, own)
    // Not only once someone looks: what is reported meanwhile is part of the record.
    await own.start()
  } catch (error) {
    console.error(`[lindworm] --twin ${which}: ${(error as Error).message}`)
    process.exit(1)
  }
}
const server = createServer(listener(createHandler({ api, twins, files: STATIC_DIR ? staticFiles(STATIC_DIR, FRAME_ANCESTORS) : undefined, cors, allowedHosts })))

server.listen(PORT, HOST, () => {
  const local = isLoopback(HOST)
  // A wildcard address is not somewhere to point a browser at; this machine is one of the places it answers.
  const shown = local || HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST.includes(':') ? `[${HOST}]` : HOST
  console.log(`Lindworm reference backend on http://${shown}:${PORT}${BASE}`)
  for (const [i, id] of [...twins.keys()].entries()) console.log(`Model ${id} on http://${shown}:${PORT}${TWINS}/${id}${gateways[i].health().simulated ? ' (a demo: its own formulas run it)' : ''}`)
  if (twins.size && !local && !ingestToken) console.log('Telemetry is taken from this machine only; set LINDWORM_INGEST_TOKEN to take it from others.')
  if (gateways.some((g) => g.people)) {
    console.log(`Who may give a command is said by a proxy ${proxyToken ? 'that sends LINDWORM_PROXY_TOKEN in X-Lindworm-Proxy' : 'on this machine; set LINDWORM_PROXY_TOKEN to have it show a token'}.`)
    if (!ingestToken) console.log('Telemetry is refused where a gateway has "people", unless LINDWORM_INGEST_TOKEN is set.')
  }
  console.log(local ? 'Reachable from this machine only; start with --host 0.0.0.0 to accept other machines.' : `Listening on ${HOST}: other machines can reach it, and it has no authentication (see SECURITY.md).`)
  if (allowedHosts !== 'any') console.log(`Answers to localhost and IP addresses${allowedHosts.length ? ` and ${allowedHosts.join(', ')}` : ''}; to reach it by another name, add the name to ALLOWED_HOSTS.`)
  if (STATIC_DIR) console.log(`Serving ${STATIC_DIR} — open http://${shown}:${PORT}/?source=live`)
  const policy = securityHeaders({ html: true, frameAncestors: FRAME_ANCESTORS })['Content-Security-Policy']
  if (policy) console.log(`Framing: ${policy}${FRAME_ANCESTORS && policy.endsWith("'none'") && !/'none'/.test(FRAME_ANCESTORS) ? '  (the list given could not be read, so nobody may frame the app)' : ''}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    api.close()
    for (const twin of twins.values()) twin.close()
    // The last of what was reported is still on its way to the disk once the last request is answered.
    server.close(() => void Promise.all(gateways.map((gateway) => gateway.close())).then(() => process.exit(0)))
  })
}
