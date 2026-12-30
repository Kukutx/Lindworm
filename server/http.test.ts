import { request as httpRequest, createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Files whose read fails as if the disk or a virus scanner refused them.
const { unreadable } = vi.hoisted(() => ({ unreadable: new Set<string>() }))
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  return {
    ...fs,
    createReadStream: (path: string, ...rest: unknown[]) => {
      if (!unreadable.has(String(path))) return (fs.createReadStream as (...args: unknown[]) => unknown)(path, ...rest)
      const stream = new Readable({ read() {} })
      process.nextTick(() => stream.destroy(Object.assign(new Error('EPERM: operation not permitted, open'), { code: 'EPERM' })))
      return stream
    },
  }
})

const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs')
const { BodyTooLarge, createApi, readBody, writeAllowed } = await import('./api.ts')
const { listener } = await import('./node.ts')
const { staticFiles } = await import('./static.ts')
const { corsHeaders, createHandler, hostAllowed, noteRefused, parseCors, parseHosts, serverOptions } = await import('./http.ts')
const { quoted } = await import('./people.ts')

const commands: unknown[] = []
const backend = {
  step() {},
  snapshot: () => ({ seq: 1 }),
  poll: () => [],
  command: (c: unknown) => {
    commands.push(c)
    return { ok: true as const }
  },
}

/** A raw request, so that paths, headers and bodies go out exactly as written. */
function send(port: number, options: { method?: string; path: string; headers?: Record<string, string>; body?: string | Buffer }) {
  return new Promise<{ status: number; headers: IncomingMessage['headers']; body: string } | { error: string }>((resolve) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: options.method ?? 'GET', path: options.path, headers: options.headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
      res.on('error', (error) => resolve({ error: String(error) }))
    })
    req.on('error', (error: NodeJS.ErrnoException) => resolve({ error: error.code ?? String(error) }))
    req.end(options.body)
  })
}

const status = (answer: Awaited<ReturnType<typeof send>>) => ('status' in answer ? answer.status : answer.error)
const command = JSON.stringify({ type: 'dock.setClosed', dockId: 'WH-01:Bay 1', closed: true })
const asJson = { 'Content-Type': 'application/json' }

describe('reference server', () => {
  let server: Server
  let port = 0
  let root = ''
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'lindworm-http-'))
    mkdirSync(join(root, 'sdk'))
    writeFileSync(join(root, 'index.html'), '<!doctype html>')
    writeFileSync(join(root, 'secret.json'), '{}')
    writeFileSync(join(root, 'locked.js'), '//')
    writeFileSync(join(root, 'sdk', 'lindworm-embed.js'), '//')
    unreadable.add(join(root, 'locked.js'))
    const api = createApi(() => backend, { trustedOrigins: ['https://erp.example.com'] })
    server = createServer(listener(createHandler({ api, files: staticFiles(root), cors: parseCors(undefined) })))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    rmSync(root, { recursive: true, force: true })
  })

  it('accepts a command from a program and from a page of its own', async () => {
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: command }))).toBe(200)
    const own = { ...asJson, Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' }
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: own, body: command }))).toBe(200)
    // An older browser that sends Origin but not Sec-Fetch-Site.
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: { ...asJson, Origin: `http://127.0.0.1:${port}` }, body: command }))).toBe(200)
  })

  it('refuses a command that a page on another site makes the browser send', async () => {
    const before = commands.length
    // The kind a page can send without the browser asking first: a form or a text/plain fetch.
    const plain = await send(port, { method: 'POST', path: '/api/v1/commands', headers: { 'Content-Type': 'text/plain' }, body: command })
    expect(status(plain)).toBe(415)
    const foreign = { ...asJson, Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: foreign, body: command }))).toBe(403)
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: { ...asJson, Origin: 'https://evil.example' }, body: command }))).toBe(403)
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: { ...asJson, Origin: 'null', 'Sec-Fetch-Site': 'cross-site' }, body: command }))).toBe(403)
    expect(status(await send(port, { method: 'POST', path: '/api/v1/debug/drop', headers: foreign }))).toBe(403)
    // Bodies a page can send without asking first, with no type or a type that only mentions JSON.
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', body: command }))).toBe(415)
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: { 'Content-Type': 'text/plain; x=json' }, body: command }))).toBe(415)
    // A trusted origin is matched whole, not by its beginning.
    const lookalike = { ...asJson, Origin: 'https://erp.example.com.evil.net', 'Sec-Fetch-Site': 'cross-site' }
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: lookalike, body: command }))).toBe(403)
    expect(commands.length).toBe(before)
    // A site the server was told to trust may.
    const trusted = await send(port, { method: 'POST', path: '/api/v1/commands', headers: { ...asJson, Origin: 'https://erp.example.com', 'Sec-Fetch-Site': 'cross-site' }, body: command })
    expect(status(trusted)).toBe(200)
  })

  it('counts the body in bytes and stops reading past the limit', async () => {
    // 6 000 euro signs are fewer than 16 384 characters but 18 000 bytes.
    const wide = JSON.stringify({ type: 'dock.setClosed', dockId: '€'.repeat(6000), closed: true })
    expect(wide.length).toBeLessThan(16 * 1024)
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: wide }))).toBe(413)
    // A body far over the limit is cut off; the client sees the refusal or the connection closing.
    expect([413, 'ECONNRESET', 'EPIPE']).toContain(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: Buffer.alloc(8 * 1024 * 1024, 32) })))
    // And the server is still there.
    expect(status(await send(port, { path: '/api/v1/health' }))).toBe(200)
  })

  it('answers a file it cannot read with an error, and keeps running', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(status(await send(port, { path: '/locked.js' }))).toBe(500)
    expect(errors).toHaveBeenCalled()
    errors.mockRestore()
    expect(status(await send(port, { path: '/index.html' }))).toBe(200)
  })

  it('lets other origins load the SDK, and decides that on the file it serves', async () => {
    const sdk = await send(port, { path: '/sdk/lindworm-embed.js' })
    expect('headers' in sdk && sdk.headers['access-control-allow-origin']).toBe('*')
    for (const path of ['/sdk/../secret.json', '/sdk/%2e%2e/secret.json', '/sdk/..%2fsecret.json']) {
      const answer = await send(port, { path })
      expect(status(answer), path).toBe(200)
      expect('headers' in answer && answer.headers['access-control-allow-origin'], path).toBeUndefined()
    }
  })
})

describe('the log of refused host names', () => {
  it('names each once an hour, says when it stops, cuts long names and keeps to printable ASCII', () => {
    const lines: string[] = []
    const warn = (line: string) => void lines.push(line)
    const log = { names: new Set<string>(), since: 0, full: false }
    const t0 = 10_000_000
    noteRefused(log, 'yard-server:8787', t0, warn)
    noteRefused(log, 'yard-server:8787', t0, warn)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('"yard-server:8787"')
    expect(lines[0]).toContain('ALLOWED_HOSTS')
    // C1 controls, which JSON leaves alone, are escaped; a long name is cut.
    noteRefused(log, 'evil\u009b31m', t0, warn)
    expect(lines[1]).toContain('"evil\\u009b31m"')
    noteRefused(log, 'x'.repeat(300), t0, warn)
    expect(lines[2]).toContain(`"${'x'.repeat(100)}" (the first 100 of its 300 characters)`)
    expect(lines[2]).not.toContain('x'.repeat(101))
    // A flood of names: fifty at most, then one line that says so.
    for (let i = 0; i < 100; i++) noteRefused(log, `junk${i}.test`, t0, warn)
    expect(lines).toHaveLength(51)
    expect(lines[50]).toContain('not logged')
    // An hour on, the real name is logged again, and a second flood is said again.
    noteRefused(log, 'yard-server:8787', t0 + 3_600_000, warn)
    expect(lines).toHaveLength(52)
    expect(lines[51]).toContain('"yard-server:8787"')
    for (let i = 0; i < 60; i++) noteRefused(log, `again${i}.test`, t0 + 3_600_000, warn)
    expect(lines).toHaveLength(102)
    expect(lines[101]).toContain('not logged')
    // A clock set back a day does not leave the log full until it catches up.
    noteRefused(log, 'after-ntp.test', t0 + 3_600_000 - 86_400_000, warn)
    expect(lines).toHaveLength(103)
    expect(lines[102]).toContain('"after-ntp.test"')
    expect(lines.every((line) => /^[\x20-\x7e]*$/.test(line))).toBe(true)
  })

  it('shows a name in printable ASCII only, and the same text for the same name', () => {
    for (const [host, shown] of [
      ['del\u007f', '"del\\u007f"'],
      ['latinÿ', '"latin\\u00ff"'],
      ['rtl‮exe.txt', '"rtl\\u202eexe.txt"'],
      ['line\nbreak', '"line\\nbreak"'],
      ['quote"back\\slash', '"quote\\"back\\\\slash"'],
    ]) {
      expect(quoted(host)).toBe(shown)
      expect(JSON.parse(quoted(host))).toBe(host)
    }
  })
})

describe('a server that answers only to its own names', () => {
  let server: Server
  let port = 0
  beforeAll(async () => {
    const api = createApi(() => backend)
    server = createServer(listener(createHandler({ api, cors: parseCors(undefined), allowedHosts: parseHosts('yard.internal') })))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })

  it('answers to its own names, and refuses a site that points its name at this machine', async () => {
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`, `app.localhost:${port}`, `YARD.internal:${port}`]) {
      expect(status(await send(port, { path: '/api/v1/health', headers: { Host: host } })), host).toBe(200)
    }
    const before = commands.length
    // DNS rebinding: the attacker's page is on its own origin, so it passes the origin checks; only its name gives it away.
    const rebound = { ...asJson, Host: `evil.test:${port}`, Origin: `http://evil.test:${port}`, 'Sec-Fetch-Site': 'same-origin' }
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: rebound, body: command }))).toBe(403)
    expect(status(await send(port, { path: '/api/v1/snapshot', headers: { Host: `evil.test:${port}` } }))).toBe(403)
    // Through a proxy that passes its upstream as Host and the browser's name on: that name is checked too,
    // wherever it stands in the list.
    for (const forwarded of [`evil.test:${port}`, `localhost, evil.test:${port}`]) {
      const proxied = { ...asJson, Host: `127.0.0.1:${port}`, 'X-Forwarded-Host': forwarded, Origin: `http://evil.test:${port}` }
      expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: proxied, body: command })), forwarded).toBe(403)
      expect(status(await send(port, { path: '/api/v1/snapshot', headers: { Host: `127.0.0.1:${port}`, 'X-Forwarded-Host': forwarded } })), forwarded).toBe(403)
    }
    expect(status(await send(port, { path: '/api/v1/snapshot', headers: { Host: `127.0.0.1:${port}`, 'X-Forwarded-Host': 'yard.internal' } }))).toBe(200)
    expect(commands.length).toBe(before)
  })

  it('says which name it refused: once in its log, and to an API caller in the words of the protocol', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const api = await send(port, { path: '/api/v1/snapshot', headers: { Host: `compose-backend:${port}`, Origin: 'https://erp.example.com' } })
      expect(status(api)).toBe(403)
      expect('headers' in api && api.headers['content-type']).toBe('application/json')
      expect('headers' in api && api.headers['access-control-allow-origin']).toBe('*')
      expect('body' in api && JSON.parse(api.body)).toEqual({ ok: false, reason: 'forbidden' })
      const page = await send(port, { path: '/', headers: { Host: `compose-backend:${port}` } })
      expect('headers' in page && page.headers['content-type']).toContain('text/plain')
      expect('body' in page && page.body).toContain(`the host name "compose-backend:${port}"`)
      expect('body' in page && page.body).toContain('ALLOWED_HOSTS')
      expect('headers' in page && page.headers['x-content-type-options']).toBe('nosniff')
      await send(port, { path: '/api/v1/snapshot', headers: { Host: `other.test:${port}` } })
      expect(warn).toHaveBeenCalledTimes(2)
      expect(warn.mock.calls[0][0]).toContain(`"compose-backend:${port}"`)
      expect(warn.mock.calls[0][0]).toContain('ALLOWED_HOSTS')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('server answers to a backend’s refusals', () => {
  let server: Server
  let port = 0
  const reasons = { next: 'constructor' }
  beforeAll(async () => {
    const odd = {
      ...backend,
      command: (c: unknown) => {
        if ((c as { type?: string }).type === 'boom') throw new Error('secret detail at /srv/app/backend.ts:42')
        return { ok: false as const, reason: reasons.next }
      },
    }
    server = createServer(listener(createHandler({ api: createApi(() => odd), cors: parseCors(undefined) })))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })

  it('give a reason it does not know 400, and keep internal errors to the server log', async () => {
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: command }))).toBe(400)
    reasons.next = 'not_found'
    expect(status(await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: command }))).toBe(404)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed = await send(port, { method: 'POST', path: '/api/v1/commands', headers: asJson, body: JSON.stringify({ type: 'boom' }) })
    expect(status(failed)).toBe(500)
    expect('body' in failed && failed.body).not.toContain('secret')
    expect(errors).toHaveBeenCalled()
    errors.mockRestore()
  })
})

describe('request bodies', () => {
  const bytes = (...parts: string[]) => {
    const read = { parts: 0, stopped: false }
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const part = parts[read.parts++]
        if (part === undefined) controller.close()
        else controller.enqueue(new TextEncoder().encode(part))
      },
      cancel: () => void (read.stopped = true),
    }, { highWaterMark: 0 })
    return { body, read }
  }
  it('stop being read once they pass the limit', async () => {
    const { body, read } = bytes('12345', '678901', 'more', 'and more')
    await expect(readBody(body, 10)).rejects.toBeInstanceOf(BodyTooLarge)
    expect(read).toEqual({ parts: 2, stopped: true })
  })

  it('are read whole when they fit, multi-byte characters included', async () => {
    await expect(readBody(bytes('€€', '€€').body, 12)).resolves.toBe('€€€€')
    // A character cut in two between parts.
    const [a, b] = [new Uint8Array([0xe2, 0x82]), new Uint8Array([0xac])]
    await expect(readBody(new ReadableStream({ start: (c) => (c.enqueue(a), c.enqueue(b), c.close()) }))).resolves.toBe('€')
    await expect(readBody(null)).resolves.toBe('')
  })
})

describe('who may send commands', () => {
  it('follows the browser’s own account of where a request comes from', () => {
    expect(writeAllowed({})).toBe(true)
    expect(writeAllowed({ 'sec-fetch-site': 'same-origin', origin: 'http://localhost:8787' })).toBe(true)
    expect(writeAllowed({ 'sec-fetch-site': 'same-site', origin: 'http://localhost:5173' })).toBe(false)
    expect(writeAllowed({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })).toBe(false)
    expect(writeAllowed({ origin: 'http://yard.example.com', host: 'yard.example.com' })).toBe(true)
    expect(writeAllowed({ origin: 'http://yard.example.com', host: 'localhost:8787' })).toBe(false)
    expect(writeAllowed({ origin: 'not a url', host: 'localhost:8787' })).toBe(false)
    expect(writeAllowed({ 'sec-fetch-site': 'cross-site', origin: 'https://erp.example.com' }, ['https://erp.example.com'])).toBe(true)
    expect(writeAllowed({ 'sec-fetch-site': 'cross-site', origin: 'https://erp.example.com.evil.net' }, ['https://erp.example.com'])).toBe(false)
  })

  it('behind a proxy that rewrites Host, compare with the host the page asked for', () => {
    // Plain HTTP to a named host: the browser sends Origin alone, and nginx passed on its upstream as Host.
    const proxied = { origin: 'http://yard.internal', host: '127.0.0.1:8787' }
    expect(writeAllowed(proxied)).toBe(false)
    expect(writeAllowed({ ...proxied, 'x-forwarded-host': 'yard.internal' })).toBe(true)
    expect(writeAllowed({ ...proxied, 'x-forwarded-host': 'yard.internal, 10.0.0.5' })).toBe(true)
    expect(writeAllowed({ ...proxied, 'x-forwarded-host': 'other.internal' })).toBe(false)
    expect(writeAllowed({ origin: 'http://yard.internal', host: 'YARD.internal' })).toBe(true)
    // The default port written out is still the same host.
    expect(writeAllowed({ ...proxied, 'x-forwarded-host': 'yard.internal:80' })).toBe(true)
    expect(writeAllowed({ origin: 'https://yard.internal', host: 'yard.internal:443' })).toBe(true)
    expect(writeAllowed({ ...proxied, 'x-forwarded-host': 'yard.internal:8080' })).toBe(false)
  })
})

describe('server settings', () => {
  it('listen on this machine only unless told otherwise', () => {
    expect(serverOptions(['node', 'standalone.js'], {}).host).toBe('127.0.0.1')
    expect(serverOptions(['node', 'standalone.js', '--host', '0.0.0.0'], {}).host).toBe('0.0.0.0')
    expect(serverOptions(['node', 'standalone.js'], { LINDWORM_HOST: '::' }).host).toBe('::')
    // HOST is left alone: some shells and CI images set it to the machine's name. Empty means unset.
    expect(serverOptions(['node', 'standalone.js'], { HOST: 'build-agent-7' }).host).toBe('127.0.0.1')
    expect(serverOptions(['node', 'standalone.js'], { LINDWORM_HOST: '' }).host).toBe('127.0.0.1')
    // Wherever it listens, it answers to this machine's names and IP addresses, and to the names it is given:
    // the Docker image listens on 0.0.0.0 and may still be published on 127.0.0.1 alone.
    expect(serverOptions(['node', 'standalone.js'], {}).allowedHosts).toEqual([])
    expect(serverOptions(['node', 'standalone.js', '--host', '0.0.0.0'], {}).allowedHosts).toEqual([])
    expect(serverOptions(['node', 'standalone.js'], { ALLOWED_HOSTS: 'Yard.internal:8080, ops.example.com *.corp.example' }).allowedHosts).toEqual(['yard.internal', 'ops.example.com', '.corp.example'])
    expect(serverOptions(['node', 'standalone.js', '--allowed-hosts', '*'], {}).allowedHosts).toBe('any')
    const warn = vi.fn()
    expect(parseHosts('bad/host [::1', warn)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
    // Entries that could never match a name, or would match another than written, are said and left out.
    expect(parseHosts('*.*.example.com ..example.com *example.com @x a@b.example', warn)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(7)
    expect(parseHosts('*.10.0.0.1 .10.0.0.1 *.[::1] .[::1]', warn)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(11)
    expect(parseHosts('compose_backend:8787 bücher.example [::1]:8787 10.0.0.1', warn)).toEqual(['compose_backend', 'xn--bcher-kva.example', '[::1]', '10.0.0.1'])
    expect(warn).toHaveBeenCalledTimes(11)

    expect(hostAllowed(undefined, [])).toBe(true)
    for (const host of ['localhost', 'localhost.:80', 'app.localhost', '127.1.2.3:80', '10.0.0.5:8787', '[::1]:8787', '[fe80::1]', '2130706433']) expect(hostAllowed(host, []), host).toBe(true)
    for (const host of ['127.0.0.1.evil.test', 'localhost.evil.test', 'evil.test', 'bad host', '', 'evil.test@localhost', 'localhost/x', 'localhost#x']) expect(hostAllowed(host, []), host).toBe(false)
    expect(hostAllowed('a.b.corp.example:443', ['.corp.example'])).toBe(true)
    expect(hostAllowed('corp.example', ['.corp.example'])).toBe(true)
    expect(hostAllowed('evilcorp.example', ['.corp.example'])).toBe(false)
    expect(serverOptions(['node', 'standalone.js', '--port', '9000', '--static', 'dist'], { PORT: '1' })).toMatchObject({ port: 9000, staticDir: 'dist' })
  })

  it('read CORS_ORIGIN as anyone, or as a list of origins', () => {
    expect(corsHeaders(parseCors(undefined), 'https://a.example')).toEqual({ 'Access-Control-Allow-Origin': '*' })
    const list = parseCors('https://a.example, https://b.example')
    expect(list).toEqual({ any: false, origins: ['https://a.example', 'https://b.example'] })
    expect(corsHeaders(list, 'https://b.example')).toEqual({ 'Access-Control-Allow-Origin': 'https://b.example', Vary: 'Origin' })
    expect(corsHeaders(list, 'https://c.example')).toEqual({ Vary: 'Origin' })
    // `*` in a list still lets anyone read, and still names only the others as trusted to send commands.
    expect(parseCors('* https://a.example')).toEqual({ any: true, origins: ['https://a.example'] })
    // Written loosely, read the way a browser sends it; what is not an origin is said and left out.
    const warn = vi.fn()
    expect(parseCors('https://ERP.example.com/, https://erp.example.com:443 erp.example.com ftp://x.example', warn)).toEqual({ any: false, origins: ['https://erp.example.com'] })
    expect(warn).toHaveBeenCalledTimes(2)
  })
})
