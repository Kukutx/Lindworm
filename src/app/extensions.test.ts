import { beforeAll, describe, expect, it, vi } from 'vitest'

beforeAll(() => {
  vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
})

async function fresh() {
  vi.resetModules()
  await import('../testing/warehouse')
  const { world } = await import('../domains/warehouse/sim/world')
  const { primeWorld, stepWorld } = await import('../domains/warehouse/sim/simulation')
  const catalog = await import('../domains/warehouse/data/catalog')
  const i18n = await import('../i18n')
  const alerts = await import('../domains/warehouse/sim/alerts')
  const wording = await import('../domains/warehouse/sim/wording')
  const tools = await import('../embed/tools')
  const { createHostApi } = await import('../embed/bridge')
  const { applyConfigExtensions: applyWording, ...extensions } = await import('./extensions')
  const { applyCatalog } = await import('../domains/warehouse/extend')
  // As main.tsx does: the shell's part of the file, then the domain's.
  const applyConfigExtensions = (settings: Parameters<typeof applyWording>[0] & Parameters<typeof applyCatalog>[0]) => {
    applyWording(settings)
    applyCatalog(settings)
  }
  const { resolveConfig } = await import('./config')
  primeWorld()
  return { world, stepWorld, catalog, i18n, alerts, wording, tools, api: createHostApi().api, resolveConfig, applyConfigExtensions, ...extensions }
}

describe('what a deployment can add through its config file', () => {
  it('carriers and products join the catalogue with sensible defaults', async () => {
    const { catalog, resolveConfig, applyConfigExtensions } = await fresh()
    applyConfigExtensions(
      resolveConfig(
        {
          catalog: {
            carriers: { 'sf-express': { name: 'SF Express', color: '#d0021b' }, broken: { name: 'No Colour', color: 'red' } },
            products: { tea: { name: 'Green Tea 500 g', category: 'Food', look: 'white' }, vague: { name: 'Something', look: 'holographic' as never } },
          },
        },
        {},
        '',
      ),
    )
    expect(catalog.CARRIERS['sf-express']).toEqual({ id: 'sf-express', name: 'SF Express', legal: 'SF Express', tagline: '', color: '#d0021b', cab: '#f4f5f8' })
    // Not a colour the painter can use: left out rather than drawn wrong.
    expect(catalog.CARRIERS.broken).toBeUndefined()
    expect(catalog.addedCarriers()).toEqual(['sf-express'])
    expect(catalog.PRODUCTS.tea).toMatchObject({ key: 'tea', name: 'Green Tea 500 g', category: 'Food', look: 'white', icon: 'white' })
    expect(catalog.PRODUCTS.vague).toMatchObject({ look: 'cardboard', category: 'General' })
  })

  it('names every object already has are refused, and change nothing', async () => {
    const { catalog, alerts, resolveConfig, applyConfigExtensions } = await fresh()
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Written as JSON is read: `__proto__` is then an ordinary key of the file, not the object's prototype.
    const file = JSON.parse(
      '{"catalog":{"carriers":{"__proto__":{"name":"Evil","color":"#000000"},"constructor":{"name":"Evil","color":"#000000"}},' +
        '"products":{"__proto__":{"name":"Evil"},"toString":{"name":"Evil"}}},"alerts":{"toString":5,"__proto__":5}}',
    )
    applyConfigExtensions(resolveConfig(file, {}, ''))
    expect(Object.getPrototypeOf(catalog.CARRIERS)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(catalog.PRODUCTS)).toBe(Object.prototype)
    expect(Object.hasOwn(catalog.CARRIERS, 'constructor')).toBe(false)
    expect(Object.hasOwn(catalog.PRODUCTS, 'toString')).toBe(false)
    expect(catalog.addedCarriers()).toEqual([])
    expect(typeof alerts.ALERT_RULES.toString).toBe('function')
    expect(String(alerts.ALERT_RULES)).toBe('[object Object]')
    expect(warnings).toHaveBeenCalled()
    warnings.mockRestore()
  })

  it('an added carrier takes its turn on the road in the demo', async () => {
    const { world, stepWorld, catalog } = await fresh()
    catalog.registerCarrier('sf-express', { name: 'SF Express', color: '#d0021b' })
    const seen = new Set<string>()
    for (let i = 0; i < 9000; i++) {
      stepWorld(0.1)
      if (i % 100 === 0) for (const t of world.trucks) if (t.phase !== 'scheduled') seen.add(t.carrier)
    }
    expect(seen.has('sf-express')).toBe(true)
    expect(seen.has('lindworm')).toBe(true)
  })

  it('a language is added whole, and an existing one reworded', async () => {
    const { i18n, resolveConfig, applyConfigExtensions } = await fresh()
    applyConfigExtensions(
      resolveConfig(
        {
          languages: { ja: { label: '日本語', locale: 'ja-JP', messages: { 'Stock on hand': '在庫', '{n} sites': '{n} 拠点' } } },
          messages: { zh: { 'Stock on hand': '现有库存' }, en: { Docks: 'Bays' }, fr: { Docks: 'Quais' } },
        },
        {},
        '',
      ),
    )
    expect(i18n.languages().map((l) => l.code)).toEqual(['en', 'zh', 'it', 'ja'])
    expect(i18n.isLang('ja')).toBe(true)
    expect(i18n.isLang('fr')).toBe(false)

    i18n.setLang('ja')
    expect(i18n.t('Stock on hand')).toBe('在庫')
    expect(i18n.t('{n} sites', { n: 3 })).toBe('3 拠点')
    // Not translated yet: English, not a blank.
    expect(i18n.t('Truck bays')).toBe('Truck bays')

    i18n.setLang('zh')
    expect(i18n.t('Stock on hand')).toBe('现有库存')
    expect(i18n.t('Truck bays')).toBe('装卸车位')

    // A language nobody registered is not switched to.
    i18n.setLang('fr')
    expect(i18n.getLang()).toBe('zh')
    // English is reworded like any other language; what is not reworded stays as written.
    i18n.setLang('en')
    expect(i18n.t('Docks')).toBe('Bays')
    expect(i18n.t('Stock on hand')).toBe('Stock on hand')
    // Rewording does not create a language: French was given words but never registered.
    expect(i18n.languages().map((l) => l.code)).toEqual(['en', 'zh', 'it', 'ja'])
  })

  it('alert thresholds change, and nonsense is ignored', async () => {
    const { world, alerts, resolveConfig, applyConfigExtensions } = await fresh()
    applyConfigExtensions(resolveConfig({ alerts: { batteryWarning: 60, stalledMinutes: -1, madeUp: 5, siteFull: 'high' as never } }, {}, ''))
    expect(alerts.ALERT_RULES.batteryWarning).toBe(60)
    expect(alerts.ALERT_RULES.stalledMinutes).toBe(3)
    expect(alerts.ALERT_RULES.siteFull).toBe(90)
    expect('madeUp' in alerts.ALERT_RULES).toBe(false)

    const forklift = world.forklifts.find((f) => f.state !== 'charging')!
    forklift.battery = 55
    expect(alerts.computeAlerts().some((a) => a.code === 'forklift.battery' && a.params.forklift === forklift.id)).toBe(true)
  })
})

describe('what a deployment can add with a script', () => {
  it('an alert rule runs beside the built-in ones and words itself', async () => {
    const { world, alerts, wording, i18n, runExtensions } = await fresh()
    runExtensions([
      (lw: import('./extensions').ExtensionApi & import('../domains/warehouse/extend').WarehouseExtensionApi) => {
        lw.addAlertRule(({ world: w, raise }) => {
          for (const t of w.trucks) if (t.phase === 'working') raise({ id: `on-bay:${t.id}`, severity: 'warning', text: `${t.id} is on a bay`, ref: { kind: 'truck', id: t.id }, siteId: t.siteId })
        })
        lw.addLanguage('zh', { messages: { [`${world.trucks.find((t) => t.phase === 'working')!.id} is on a bay`]: '有车在车位上' } })
      },
    ])
    const custom = alerts.computeAlerts().filter((a) => a.code === 'custom')
    expect(custom.length).toBe(world.trucks.filter((t) => t.phase === 'working').length)
    expect(custom[0].id.startsWith('custom:on-bay:')).toBe(true)
    expect(custom[0].severity).toBe('warning')
    expect(wording.alertText(custom[0])).toMatch(/is on a bay$/)
    i18n.setLang('zh')
    expect(custom.map((a) => wording.alertText(a))).toContain('有车在车位上')
    i18n.setLang('en')
  })

  it('a rule that throws is skipped and the built-in alerts still come through', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { alerts } = await fresh()
    const remove = alerts.addAlertRule(() => {
      throw new Error('bad rule')
    })
    expect(alerts.computeAlerts().some((a) => a.code === 'stock.low')).toBe(true)
    // Alerts are worked out several times a second; the failure is reported once.
    alerts.computeAlerts()
    alerts.computeAlerts()
    expect(error).toHaveBeenCalledTimes(1)
    remove()
    error.mockClear()
    alerts.computeAlerts()
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('a tool is listed, checked and run like a built-in one', async () => {
    const { tools, api, world, extensionApi } = await fresh()
    extensionApi().addTool(
      {
        name: 'count_trucks',
        description: 'Counts the trucks at a site that are in a given status.',
        input_schema: { type: 'object', properties: { site: { type: 'string' }, status: { type: 'string', enum: ['working', 'enroute'] } }, required: ['site'], additionalProperties: false },
        effect: 'read',
      },
      (input, host) => ({ count: host.getState().trucks.filter((t) => t.site === input.site && (!input.status || t.status === input.status)).length }),
    )
    expect(api.tools().some((tool) => tool.name === 'count_trucks')).toBe(true)
    const expected = world.trucks.filter((t) => t.siteId === 'WH-01' && t.phase === 'working').length
    expect(await api.callTool('count_trucks', { site: 'WH-01', status: 'working' })).toEqual({ ok: true, result: { count: expected } })
    // Same checks as a built-in tool.
    expect(await api.callTool('count_trucks', {})).toMatchObject({ ok: false, error: expect.stringContaining('"site" is required') })
    expect(await api.callTool('count_trucks', { site: 'WH-01', status: 'flying' })).toMatchObject({ ok: false, error: expect.stringContaining('must be one of') })

    // A handler that throws is an answer, not a crash; a built-in tool cannot be replaced.
    extensionApi().addTool({ name: 'explode', description: 'Always fails, to show what a failing tool looks like.', input_schema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read' }, () => {
      throw new Error('boom')
    })
    expect(await api.callTool('explode')).toMatchObject({ ok: false, error: expect.stringContaining('boom') })
    const before = tools.tools().length
    extensionApi().addTool({ ...tools.tools()[0] }, () => 'hijacked')
    expect(tools.tools().length).toBe(before)
    expect(await api.callTool('get_state')).toMatchObject({ ok: true, result: { sites: expect.any(Array) } })
  })

  it('a tool that changes the yard is refused in a read-only view, built in or not', async () => {
    const { api, extensionApi, resolveConfig } = await fresh()
    const { config } = await import('./config')
    let ran = 0
    extensionApi().addTool({ name: 'reroute_truck', description: 'Sends a truck to another site. Changes what happens in the yard.', input_schema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'operation' }, () => ++ran)
    expect(await api.callTool('reroute_truck')).toEqual({ ok: true, result: 1 })

    Object.assign(config, resolveConfig({ features: { actions: false } }, {}, ''))
    expect(api.tools().some((tool) => tool.name === 'reroute_truck')).toBe(false)
    expect(await api.callTool('reroute_truck')).toEqual({ ok: false, error: 'rejected: forbidden' })
    expect(ran).toBe(1)
  })

  it('modules named in the config are loaded and run; one that fails is skipped', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { catalog, loadExtensionModules, runExtensions } = await fresh()
    const asked: string[] = []
    const loaded = await loadExtensionModules(['./rules.js', './missing.js', './empty.js'], async (url) => {
      asked.push(url)
      if (url.endsWith('missing.js')) throw new Error('404')
      if (url.endsWith('empty.js')) return {}
      return { default: (lw: import('./extensions').ExtensionApi & import('../domains/warehouse/extend').WarehouseExtensionApi) => lw.addCarrier('yto', { name: 'YTO', color: '#5b2d90' }) }
    })
    expect(asked).toEqual(['./rules.js', './missing.js', './empty.js'])
    expect(loaded).toHaveLength(1)
    // What was skipped is kept for getState().startup and the notice, as the config names it.
    const { startupState } = await import('./startup')
    expect(startupState.skipped).toEqual(['./missing.js', './empty.js'])
    runExtensions(loaded)
    expect(catalog.CARRIERS.yto?.name).toBe('YTO')
    expect(error).toHaveBeenCalledTimes(2)
    error.mockRestore()
  })

  it('a module that never arrives is given up on, and the view starts without it', async () => {
    vi.useFakeTimers()
    try {
      const { loadExtensionModules } = await fresh()
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const run = () => {}
      const loading = loadExtensionModules(['./hangs.js', './fine.js'], (url) => (url.endsWith('hangs.js') ? new Promise(() => {}) : Promise.resolve({ default: run })), 10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(await loading).toEqual([run])
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('hangs.js'), expect.anything())
      errors.mockRestore()
    } finally {
      vi.useRealTimers()
    }
  })

  it('modules that never arrive are waited for together, not one after another', async () => {
    vi.useFakeTimers()
    try {
      const { loadExtensionModules } = await fresh()
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const first = () => {}
      const last = () => {}
      const loading = loadExtensionModules(['./a.js', './hangs1.js', './hangs2.js', './hangs3.js', './z.js'], (url) =>
        url.includes('hangs') ? new Promise(() => {}) : Promise.resolve({ default: url.endsWith('a.js') ? first : last }),
      )
      let done = false
      void loading.then(() => (done = true))
      await vi.advanceTimersByTimeAsync(10_000)
      expect(done).toBe(true)
      expect(await loading).toEqual([first, last])
      const { startupState } = await import('./startup')
      expect(startupState.skipped).toEqual(['./hangs1.js', './hangs2.js', './hangs3.js'])
      errors.mockRestore()
    } finally {
      vi.useRealTimers()
    }
  })

  it('one broken extension does not stop the others', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { catalog, runExtensions } = await fresh()
    runExtensions([
      () => {
        throw new Error('broken extension')
      },
      'not a function',
      (lw: import('./extensions').ExtensionApi & import('../domains/warehouse/extend').WarehouseExtensionApi) => lw.addCarrier('dhl', { name: 'DHL', color: '#ffcc00' }),
    ])
    expect(catalog.CARRIERS.dhl?.name).toBe('DHL')
    expect(error).toHaveBeenCalledTimes(1)
    runExtensions(undefined)
    runExtensions({ not: 'a list' })
    error.mockRestore()
  })
})
