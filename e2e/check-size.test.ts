import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { measure, tooLarge } from './check-size.mjs'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

/** A build with files of these sizes in kB, of what does not compress. */
function build(files: Record<string, number>, named: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'check-size-'))
  roots.push(root)
  mkdirSync(join(root, 'assets'))
  for (const [file, kB] of Object.entries(files)) writeFileSync(join(root, 'assets', file), randomBytes(kB * 1000))
  writeFileSync(join(root, 'index.html'), named.map((f) => (f.endsWith('.css') ? `<link rel="stylesheet" href="/assets/${f}">` : `<script type="module" src="/assets/${f}"></script>`)).join('\n'))
  return measure(root)
}
const limits = { start: 50, later: 20, town: 20, square: 10 }

test('what the page names counts together, and each part fetched later by itself', () => {
  const files = { 'index-a.js': 20, 'three-b.js': 20, 'index-c.css': 5, 'factory-d.js': 15, 'hall-e.js': 15 }
  const named = ['index-a.js', 'three-b.js', 'index-c.css']
  expect(tooLarge(build(files, named), limits)).toEqual([])
  expect(tooLarge(build({ ...files, 'three-b.js': 30 }, named), limits)).toEqual([expect.stringMatching(/at the start is 55 kB, over 50: assets\/three-b\.js 30/)])
  expect(tooLarge(build({ ...files, 'hall-e.js': 25 }, named), limits)).toEqual(['assets/hall-e.js is 25 kB, over 20'])
})

test('each file of a town counts, and a square of it is held to less', () => {
  build({ 'index-a.js': 1 }, ['index-a.js'])
  const root = roots.at(-1)!
  mkdirSync(join(root, 'towns', 'here'), { recursive: true })
  writeFileSync(join(root, 'towns', 'here.json'), randomBytes(15_000))
  writeFileSync(join(root, 'towns', 'here', 's0_0.json'), randomBytes(15_000))
  expect(tooLarge(measure(root), limits)).toEqual(['towns/here/s0_0.json is 15 kB, over 10'])
})

test('a folder that is no build is no pass', () => {
  expect(() => build({ 'index-a.js': 1 }, [])).toThrow('names no script')
})
