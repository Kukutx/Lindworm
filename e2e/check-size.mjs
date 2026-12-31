// @ts-check
// What a visitor has to download, held to a limit: npm run check:size, after a build. A file that outgrows its limit fails, and
// whoever needs the room raises the limit in the same change, so that it is seen.
// Usage: node e2e/check-size.mjs [outDir]
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { argv } from 'node:process'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

/** In kB as they travel, compressed. A few per cent above what they were when last set (2026-12-31). */
export const LIMITS = {
  /** What the page names itself: loaded by everybody, before anything shows. 440 measured. */
  start: 455,
  /** Each script fetched later, such as a business with its scene. 58 measured. */
  later: 62,
  /** A town's file, loaded once the view is up: of a whole city, 62,532 buildings, as it looks from afar, and how high its ground is at 58,295 places, which is 59 of it. 476 measured. */
  town: 500,
  /** Each square of one, of which a view fetches some thirty. 31 measured. */
  square: 35,
}
const isSquare = (/** @type {string} */ file) => file.split('/').length > 2

/** @param {string} dir a build */
export function measure(dir) {
  const page = readFileSync(join(dir, 'index.html'), 'utf8')
  const kB = (/** @type {string} */ file) => gzipSync(readFileSync(join(dir, file))).length / 1000
  const named = [...page.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
  if (!named.some((f) => f.endsWith('.js'))) throw new Error(`${dir}/index.html names no script: is it a build?`)
  const scripts = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js')).map((f) => `assets/${f}`)
  // A build need not have any.
  const towns = existsSync(join(dir, 'towns')) ? readdirSync(join(dir, 'towns'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.\w+$/.test(f)).map((f) => `towns/${f.replaceAll('\\', '/')}`) : []
  const list = (/** @type {string[]} */ files) => files.map((file) => ({ file, kB: kB(file) })).sort((a, b) => b.kB - a.kB)
  return { start: list(named), later: list(scripts.filter((f) => !named.includes(f))), town: list(towns) }
}

/** What is over its limit, in words. @param {ReturnType<typeof measure>} sizes */
export function tooLarge(sizes, limits = LIMITS) {
  const start = sizes.start.reduce((sum, f) => sum + f.kB, 0)
  return [
    ...(start > limits.start ? [`what loads at the start is ${start.toFixed(0)} kB, over ${limits.start}: ${sizes.start.map((f) => `${f.file} ${f.kB.toFixed(0)}`).join(', ')}`] : []),
    ...sizes.later.filter((f) => f.kB > limits.later).map((f) => `${f.file} is ${f.kB.toFixed(0)} kB, over ${limits.later}`),
    ...sizes.town.flatMap(({ file, kB }) => {
      const limit = isSquare(file) ? limits.square : limits.town
      return kB > limit ? [`${file} is ${kB.toFixed(0)} kB, over ${limit}`] : []
    }),
  ]
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) {
  const sizes = measure(argv[2] ?? 'dist')
  const start = sizes.start.reduce((sum, f) => sum + f.kB, 0)
  console.log(`At the start ${start.toFixed(0)} kB of ${LIMITS.start}; the largest later part ${sizes.later[0].file} ${sizes.later[0].kB.toFixed(0)} kB of ${LIMITS.later}; the largest town ${(sizes.town[0]?.kB ?? 0).toFixed(0)} kB of ${LIMITS.town}`)
  const wrong = tooLarge(sizes)
  for (const line of wrong) console.error(`Too large: ${line}`)
  if (wrong.length) process.exitCode = 1
}
