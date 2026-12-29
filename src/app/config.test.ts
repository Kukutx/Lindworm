import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURES, readConfigFile, resolveConfig, siteLabels, type WareTrackConfig } from './config'

// The files a deployer actually reads: the schema their editor validates against, and the example they copy.
const files = import.meta.glob<Record<string, any>>('../../public/waretrack.config.*.json', { import: 'default', eager: true })
const schema = files['../../public/waretrack.config.schema.json']
const example = files['../../public/waretrack.config.example.json'] as WareTrackConfig & { $schema?: string }

describe('settings', () => {
  it('default to everything on, the demo, and the built-in names', () => {
    const c = resolveConfig({}, {}, '')
    expect(c.ui).toBe('full')
    expect(c.live).toBe(false)
    expect(c.apiBase).toBe('/api/v1')
    expect(c.brand.name).toBe('WareTrack')
    expect(c.user).toMatchObject({ name: 'Alex Chen' })
    expect(FEATURES.every((f) => c.features[f])).toBe(true)
    expect(c.embedOrigins).toEqual([])
  })

  it('ignore a field of the wrong type, and keep the rest of the file', () => {
    const typo = { source: 'live', brand: { name: 5 }, user: { name: 7 }, apiBase: 9, sites: 'all', features: 'none', ui: 'compact' } as unknown as WareTrackConfig
    const c = resolveConfig(typo, {}, '')
    expect(c.live).toBe(true)
    expect(c.ui).toBe('compact')
    expect(c.brand.name).toBe('WareTrack')
    expect(c.user).toEqual({ name: 'Alex Chen', role: 'Operations Manager' })
    expect(c.apiBase).toBe('/api/v1')
    expect(c.sites).toEqual({})
    expect(resolveConfig({ user: null }, {}, '').user).toBeNull()
    expect(resolveConfig({ user: { name: ' Dana ' } }, {}, '').user).toEqual({ name: 'Dana' })
    expect(resolveConfig({ source: 5 } as unknown as WareTrackConfig, {}, '?source=live').live).toBe(true)
  })

  it('take the deployment’s word over the build’s, and the URL’s over both', () => {
    expect(resolveConfig({}, { VITE_WORLD_SOURCE: 'live' }, '').live).toBe(true)
    expect(resolveConfig({ source: 'demo' }, { VITE_WORLD_SOURCE: 'live' }, '').live).toBe(false)
    // A build setting can be overridden from the URL; a deployment that names its source cannot.
    expect(resolveConfig({}, { VITE_WORLD_SOURCE: 'live' }, '?source=demo').live).toBe(false)
    expect(resolveConfig({}, {}, '?source=live').live).toBe(true)
    expect(resolveConfig({ source: 'demo' }, {}, '?source=live').live).toBe(false)
    expect(resolveConfig({ source: 'live' }, {}, '?source=demo').live).toBe(true)
    expect(resolveConfig({ apiBase: 'https://erp.example/api/v1' }, { VITE_API_BASE: '/other' }, '').apiBase).toBe('https://erp.example/api/v1')
    expect(resolveConfig({ ui: 'compact' }, {}, '').ui).toBe('compact')
    expect(resolveConfig({ ui: 'compact' }, {}, '?ui=none').ui).toBe('none')
    // Less interface can be asked for, more cannot.
    expect(resolveConfig({ ui: 'compact' }, {}, '?ui=full').ui).toBe('compact')
    expect(resolveConfig({ ui: 'none' }, {}, '?ui=compact').ui).toBe('none')
    expect(resolveConfig({ ui: 'compact' }, {}, '?ui=full').features.kpi).toBe(false)
    expect(resolveConfig({}, {}, '?ui=enormous').ui).toBe('full')
  })

  it('apply a preset, then what the deployment switches off', () => {
    const compact = resolveConfig({}, {}, '?ui=compact').features
    expect(compact).toMatchObject({ topbar: false, kpi: false, operations: false, detail: true, controls: true, interior: true, actions: true })
    const none = resolveConfig({}, {}, '?ui=none').features
    expect(none).toMatchObject({ detail: false, controls: false, interior: true, actions: true })

    const readOnly = resolveConfig({ features: { actions: false, tour: false } }, {}, '').features
    expect(readOnly).toMatchObject({ actions: false, tour: false, kpi: true })
    // A deployment cannot bring back what a preset leaves out.
    expect(resolveConfig({ ui: 'compact', features: { kpi: true } }, {}, '').features.kpi).toBe(false)
  })

  it('let a URL take features away but never give them back', () => {
    const c = resolveConfig({ features: { actions: false } }, {}, '?features=-kpi,-tracker,actions,+actions,-nonsense')
    expect(c.features).toMatchObject({ kpi: false, tracker: false, actions: false, operations: true })
  })

  it('do not let a URL name a trusted origin', () => {
    const c = resolveConfig({ embedOrigins: ['https://erp.example.com'] }, { VITE_EMBED_ORIGINS: 'https://crm.example.com, https://erp.example.com' }, '?embedOrigins=https://evil.example&host=https://evil.example')
    expect(c.embedOrigins.sort()).toEqual(['https://crm.example.com', 'https://erp.example.com'])
  })

  it('carry the customer’s own names', () => {
    const c = resolveConfig({ brand: { name: '  Acme Yard ' }, user: null, language: 'zh', theme: 'dark', sites: { 'WH-02': { name: '苏州配送中心' } } }, {}, '')
    expect(c.brand.name).toBe('Acme Yard')
    expect(c.user).toBeNull()
    expect(c.language).toBe('zh')
    expect(c.theme).toBe('dark')
    expect(c.sites['WH-02']).toEqual({ name: '苏州配送中心' })
    // Nonsense is ignored rather than passed on.
    expect(resolveConfig({ language: 'not a language' as never, theme: 'sepia' as never }, {}, '')).toMatchObject({ language: undefined, theme: undefined })
    // A language code is carried; whether the deployment has that language is settled when languages are registered.
    expect(resolveConfig({ language: 'ja' }, {}, '').language).toBe('ja')
  })

  it('read site names as own keys of the sites the build has, and nothing else', () => {
    const file = JSON.parse('{"__proto__": {"name": "polluted"}, "WH-02": {"name": "Suzhou DC", "capacity": 1, "enabled": true}, "WH-09": {"name": "nowhere"}, "WH-03": null}')
    const labels = siteLabels(resolveConfig({ sites: file }, {}, '').sites, ['WH-01', 'WH-02', 'WH-03'])
    expect(labels).toEqual([['WH-02', { name: 'Suzhou DC' }]])
    expect(({} as Record<string, unknown>).name).toBeUndefined()
  })

  it('choose a rendering quality, adapting by default', () => {
    expect(resolveConfig({}, {}, '').quality).toBe('auto')
    expect(resolveConfig({ quality: 'low' }, {}, '').quality).toBe('low')
    expect(resolveConfig({ quality: 'low' }, {}, '?quality=high').quality).toBe('high')
    expect(resolveConfig({ quality: 'ultra' as never }, {}, '?quality=maximum').quality).toBe('auto')
  })

  it('are described by a schema that names every feature and every field', () => {
    expect(Object.keys(schema.properties.features.properties).sort()).toEqual([...FEATURES].sort())
    const fields: (keyof WareTrackConfig)[] = ['brand', 'user', 'language', 'theme', 'domain', 'model', 'region', 'source', 'apiBase', 'ui', 'features', 'sites', 'embedOrigins', 'quality', 'catalog', 'languages', 'messages', 'alerts', 'extensions']
    expect(Object.keys(schema.properties).filter((key) => key !== '$schema').sort()).toEqual([...fields].sort())
  })

  it('accept the example file as it ships', () => {
    const { $schema, ...file } = example
    expect($schema).toBe('./waretrack.config.schema.json')
    // Nothing in the example that the schema does not know.
    expect(Object.keys(file).filter((key) => !(key in schema.properties))).toEqual([])
    expect(Object.keys(file.features ?? {}).filter((key) => !(FEATURES as readonly string[]).includes(key))).toEqual([])
    const c = resolveConfig(file, {}, '')
    expect(c.brand.name).toBe('Acme Yard')
    expect(c.user).toEqual({ name: 'Li Wei', role: 'Dispatch Lead' })
    expect(c.embedOrigins).toEqual(['https://erp.example.com'])
  })
})

describe('the config file', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  const answer = (status: number, body: string, type: string) => (async () => new Response(body, { status, headers: { 'Content-Type': type } })) as unknown as typeof fetch

  it('is absent on a 404, or when the app itself answers in its place', async () => {
    expect(await readConfigFile('/c.json', answer(404, 'Not found', 'text/plain'))).toEqual({ state: 'none' })
    expect(await readConfigFile('/c.json', answer(200, '<!doctype html><div id="root">', 'text/html; charset=utf-8'))).toEqual({ state: 'none' })
  })

  it('is read for what it holds, whatever type the host labels it', async () => {
    for (const type of ['application/json', 'text/plain', 'application/octet-stream', '']) {
      expect(await readConfigFile('/c.json', answer(200, '{"source":"live"}', type)), type).toEqual({ state: 'loaded', file: { source: 'live' } })
    }
  })

  it('is there but unusable when it is not a JSON object, the server fails, or it never arrives', async () => {
    for (const [status, body] of [
      [200, '{"source": "live",}'],
      [200, '[1, 2]'],
      [200, 'null'],
      [503, '{}'],
      [403, 'Forbidden'],
    ] as const) {
      expect((await readConfigFile('/c.json', answer(status, body, 'application/json'))).state, `${status} ${body}`).toBe('unreadable')
    }
    const offline = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    expect(await readConfigFile('/c.json', offline)).toEqual({ state: 'unreadable', reason: 'it could not be fetched' })

    vi.useFakeTimers()
    const silent = ((_: string, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch
    const waiting = readConfigFile('/c.json', silent, 10_000)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await waiting).toEqual({ state: 'unreadable', reason: 'it did not arrive within 10 s' })

    // Headers in time, then a body that stops: still a timeout, not bad JSON.
    const stalled = ((_: string, init?: RequestInit) =>
      Promise.resolve({
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: () => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      })) as unknown as typeof fetch
    const halfway = readConfigFile('/c.json', stalled, 10_000)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await halfway).toEqual({ state: 'unreadable', reason: 'it did not arrive within 10 s' })
  })

  it('when unusable, leaves the defaults and says so for the view and a host to show', async () => {
    vi.resetModules()
    await import('../testing/warehouse')
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('fetch', answer(200, '{"source": "live",}', 'application/json'))
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { loadConfig } = await import('./config')
    const { startupState } = await import('./startup')
    const settings = await loadConfig()
    expect(startupState.config).toBe('unreadable')
    expect(settings.live).toBe(false)
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('not valid JSON'))
    errors.mockRestore()

    vi.resetModules()

    await import('../testing/warehouse')
    vi.stubGlobal('fetch', answer(200, '{"source": "live"}', 'application/json'))
    const fresh = await import('./config')
    expect((await fresh.loadConfig()).live).toBe(true)
    expect((await import('./startup')).startupState.config).toBe('loaded')
  })
})
