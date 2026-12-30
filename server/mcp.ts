import { createInterface } from 'node:readline'
import page from 'virtual:map-page'
import { version } from '../package.json'
import { serveMcp, signed } from './mcpCore.ts'
import { twinKit } from './mcpTwin.ts'
import { httpBackend, warehouseKit } from './mcpWarehouse.ts'

/**
 * The MCP server on stdio: one JSON-RPC message per line in, one per line out.
 * Anything it has to say to a person goes to stderr, because stdout is the
 * protocol.
 *
 *   npm run build:mcp
 *   node dist-mcp/mcp.js --api http://localhost:8787/api/v1            the warehouse
 *   node dist-mcp/mcp.js --api http://localhost:8787/api/v2/factory    a modelled twin, by its gateway
 *
 * Options, as flags or environment variables:
 *
 *   --api, LINDWORM_API        the backend's base URL (default http://localhost:8787/api/v1); one that ends in
 *                               /api/v2/{model} is a modelled twin's
 *   --read-only, LINDWORM_READ_ONLY=1
 *                               offer the read tools only, no operator commands
 *   LINDWORM_API_TOKEN         sent with every request as `Authorization: Bearer …`, for a proxy that signs callers in
 *                               before the backend. What the assistant may do is then what that caller may
 *
 * To use it from Claude Code, with the reference backend running (`npm run api`):
 *
 *   claude mcp add lindworm -- node /absolute/path/to/dist-mcp/mcp.js
 */
const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? (process.argv[i + 1] ?? '') : undefined
}
const api = flag('api') || process.env.LINDWORM_API || 'http://localhost:8787/api/v1'
const readOnly = process.argv.includes('--read-only') || process.env.LINDWORM_READ_ONLY === '1'

const token = process.env.LINDWORM_API_TOKEN
if (token && !/^[\x21-\x7e]+$/.test(token)) {
  // Said here: a request would fail with a message that quotes it.
  console.error('LINDWORM_API_TOKEN has a space, a line break or a letter in it that no header can carry')
  process.exit(1)
}
const fetcher = signed(token)

const server = serveMcp(/\/v2\/[^/]+\/?$/.test(api) ? () => twinKit(api, { readOnly, page, fetcher }) : warehouseKit(httpBackend(api, fetcher), { readOnly }), version)
console.error(`lindworm MCP server · backend ${api}${readOnly ? ' · read-only' : ''}`)

const send = (message: unknown) => process.stdout.write(`${JSON.stringify(message)}\n`)

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return
  let message: unknown
  try {
    message = JSON.parse(line)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    return
  }
  // A batch is answered as a batch; anything else one for one.
  const all = Array.isArray(message) ? message : [message]
  Promise.all(all.map((m) => server.handle(m))).then((answers) => {
    const replies = answers.filter((a) => a !== null)
    if (Array.isArray(message)) {
      if (replies.length) send(replies)
    } else if (replies[0]) send(replies[0])
  })
})
