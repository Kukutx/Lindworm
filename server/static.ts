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
