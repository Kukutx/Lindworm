import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { Readable } from 'node:stream'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  '.glb': 'model/gltf-binary',
}

/**
 * Maps a request path to a file to serve from `root`, for a single-page app:
 * a real file inside `root` is served as itself, anything else gets the app
 * shell so that deep links work.
 *
 * It never returns a path outside `root`. The separator in the check matters:
 * a sibling folder such as `dist-api` also starts with `dist`.
 */
export function resolveStatic(root: string, urlPath: string): { file: string; immutable: boolean } {
  const shell = join(root, 'index.html')
  let wanted = ''
  try {
    wanted = normalize(join(root, decodeURIComponent(urlPath)))
  } catch {
    // malformed escape in the path: fall through to the shell
  }
  const inside = wanted.startsWith(root + sep)
  const file = inside && existsSync(wanted) && statSync(wanted).isFile() ? wanted : shell
  // Vite names everything under assets/ by content hash, so it can be cached for good.
  return { file, immutable: file.startsWith(join(root, 'assets') + sep) }
}

/**
 * Response headers for a page or file this server sends. `frameAncestors`
 * lists who may put the view in a frame: the browser enforces it, which makes
 * it the outer wall around the origin check the view does itself. A list that
 * cannot be read closes the door rather than leaving it open.
 */
export function securityHeaders(options: { html: boolean; frameAncestors?: string }): Record<string, string> {
  const headers: Record<string, string> = { 'X-Content-Type-Options': 'nosniff' }
  if (!options.html) return headers
  headers['Referrer-Policy'] = 'no-referrer'
  const sources = (options.frameAncestors ?? '').split(/[\s,]+/).filter(Boolean)
  if (!sources.length) return headers
  // A list with anything in it that is not a source is a mistake, and a mistake here must not
  // open the door: the answer is then that nobody may frame the app, until the list is fixed.
  const valid = sources.every((source) => /^('self'|'none'|\*|https?:\/\/[\w.*:-]+)$/.test(source))
  headers['Content-Security-Policy'] = `frame-ancestors ${valid ? sources.join(' ') : "'none'"}`
  return headers
}

/** Opens a file; one that cannot be read is an error answer, never an uncaught exception. */
function send(file: string, headers: Record<string, string>): Promise<Response> {
  const stream = createReadStream(file)
  return new Promise((resolve) => {
    stream.once('open', () => resolve(new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers })))
    stream.once('error', (error: NodeJS.ErrnoException) => {
      console.error(`[lindworm] could not read ${file}: ${error.code ?? error.message}`)
      const missing = error.code === 'ENOENT'
      resolve(new Response(missing ? 'Not found' : 'Could not read the file', { status: missing ? 404 : 500, headers: { 'Content-Type': 'text/plain' } }))
    })
  })
}

/** Serves a folder, given by its absolute path: what `createHandler` takes as `files`. */
export function staticFiles(root: string, frameAncestors?: string) {
  return async (method: string, path: string): Promise<Response | null> => {
    const { file, immutable } = resolveStatic(root, path)
    if (!existsSync(file)) return null
    const headers: Record<string, string> = {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...securityHeaders({ html: extname(file) === '.html', frameAncestors }),
    }
    // The embedding SDK is meant to be imported by pages on other origins. Decided on the
    // file that is served, not on the path asked for: `/sdk/../x` is not part of the SDK.
    if (file.startsWith(join(root, 'sdk') + sep)) headers['Access-Control-Allow-Origin'] = '*'
    return method === 'HEAD' ? new Response(null, { headers }) : send(file, headers)
  }
}
