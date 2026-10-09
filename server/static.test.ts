import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveStatic } from './static.ts'

describe('static file resolution', () => {
  let base = ''
  let root = ''
  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'waretrack-'))
    root = join(base, 'dist')
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'index.html'), '<!doctype html>')
    writeFileSync(join(root, 'favicon.svg'), '<svg/>')
    writeFileSync(join(root, 'assets', 'index-abc123.js'), '//')
    // A sibling whose name starts with the root's name, and a file above it.
    mkdirSync(join(base, 'dist-api'))
    writeFileSync(join(base, 'dist-api', 'standalone.js'), 'secret')
    writeFileSync(join(base, 'package.json'), '{}')
  })
  afterAll(() => rmSync(base, { recursive: true, force: true }))

  const shell = () => join(root, 'index.html')

  it('serves real files as themselves', () => {
    expect(resolveStatic(root, '/favicon.svg')).toEqual({ file: join(root, 'favicon.svg'), immutable: false })
    expect(resolveStatic(root, '/assets/index-abc123.js')).toEqual({ file: join(root, 'assets', 'index-abc123.js'), immutable: true })
  })

  it('serves the app shell for the root and for deep links', () => {
    expect(resolveStatic(root, '/')).toEqual({ file: shell(), immutable: false })
    expect(resolveStatic(root, '/sites/WH-02')).toEqual({ file: shell(), immutable: false })
    expect(resolveStatic(root, '/assets')).toEqual({ file: shell(), immutable: false })
  })

  it('never leaves the folder it serves', () => {
    for (const path of ['/../package.json', '/..%2fpackage.json', '/..%2f..%2fpackage.json', '/../dist-api/standalone.js', '/..%2fdist-api%2fstandalone.js', '/assets/..%2f..%2fdist-api/standalone.js', '/%2e%2e/dist-api/standalone.js']) {
      expect(resolveStatic(root, path).file, path).toBe(shell())
    }
  })

  it('treats a malformed path as not found', () => {
    expect(resolveStatic(root, '/%E0%A4%A').file).toBe(shell())
  })
})
