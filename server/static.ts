import { existsSync, statSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'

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
