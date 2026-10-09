import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveStatic, securityHeaders } from './static.ts'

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

describe('response headers', () => {
  it('always forbid content sniffing, and add page-level ones to pages only', () => {
    expect(securityHeaders({ html: false })).toEqual({ 'X-Content-Type-Options': 'nosniff' })
    expect(securityHeaders({ html: true })).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' })
  })

  it('say who may frame the app when told', () => {
    expect(securityHeaders({ html: true, frameAncestors: "'self' https://erp.example.com" })['Content-Security-Policy']).toBe("frame-ancestors 'self' https://erp.example.com")
    expect(securityHeaders({ html: true, frameAncestors: 'https://a.example.com, https://*.example.org:8443' })['Content-Security-Policy']).toBe('frame-ancestors https://a.example.com https://*.example.org:8443')
    expect(securityHeaders({ html: true, frameAncestors: "'none'" })['Content-Security-Policy']).toBe("frame-ancestors 'none'")
  })

  it('close the door on a list they cannot read, rather than leave it open', () => {
    // A stray semicolon would otherwise let the rest of the string add directives of its own.
    expect(securityHeaders({ html: true, frameAncestors: "https://ok.example; script-src * 'unsafe-inline'" })['Content-Security-Policy']).toBe("frame-ancestors 'none'")
    expect(securityHeaders({ html: true, frameAncestors: 'https://erp.example.com;' })['Content-Security-Policy']).toBe("frame-ancestors 'none'")
    expect(securityHeaders({ html: true, frameAncestors: 'erp.example.com' })['Content-Security-Policy']).toBe("frame-ancestors 'none'")
    // Nothing configured is not a mistake: no policy, as before.
    expect(securityHeaders({ html: true, frameAncestors: '   ' })['Content-Security-Policy']).toBeUndefined()
    expect(securityHeaders({ html: true })['Content-Security-Policy']).toBeUndefined()
  })
})
