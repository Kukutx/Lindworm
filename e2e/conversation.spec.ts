import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { serveMcp } from '../server/mcpCore.ts'
import { twinKit } from '../server/mcpTwin.ts'
import { buildPage } from '../server/mapView/build.ts'
import { createApi } from '../server/api.ts'
import { createGateway } from '../server/twin.ts'
import { readModel } from '../src/twin/model.ts'
import { audit, report, type Finding } from './axe'
import { expect, isPhone, press, test } from './fixtures'

/**
 * The map an assistant shows in the conversation (server/mapView/), in a client made here: a frame in a sandbox with the
 * policy a client has to give a page that declares nothing, and the MCP server of a demo behind it.
 */
const POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'"

// Chrome applies an emulated phone's pixel ratio twice to a frame in a sandbox, which would be a third as wide.
test.use({ deviceScaleFactor: 1 })

const demo = (name: string) => createGateway({ model: readModel(JSON.parse(readFileSync(`src/domains/model/models/${name}.json`, 'utf8'))).model! })

async function client(page: Page, gateway: ReturnType<typeof createGateway>, args: object, context: object) {
  const api = createApi(() => gateway)
  const fetcher = (async (url: string, init?: RequestInit) => (await api.fetch(new Request(url, init), new URL(url).pathname))!) as typeof fetch
  const html = await buildPage()
  const server = serveMcp(() => twinKit('http://twin.test', { fetcher, page: html }))
  const calls: { name: string; arguments: object }[] = []
  let away = false
  const ask = async (method: string, params: Record<string, unknown>) => {
    if (away) return { isError: true, content: [{ type: 'text', text: 'away' }] }
    if (method === 'tools/call') calls.push(params as (typeof calls)[number])
    const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } }
    return ((await server.handle({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta } })) as { result: Record<string, unknown> }).result
  }
  await page.exposeFunction('ask', ask)
  const uri = ((await ask('tools/list', {})).tools as { name: string; _meta?: { ui: { resourceUri: string } } }[]).find((t) => t.name === 'show_map')!._meta!.ui.resourceUri
  const text = ((await ask('resources/read', { uri })).contents as { text: string }[])[0].text
  // At an address of its own: Chrome falls over a frame in a sandbox on a page that has none.
  await page.route('**/conversation', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>A conversation</title><body style="margin:0"><main><h1>A conversation</h1><iframe title="Map" sandbox="allow-scripts" style="width:100%;height:120px;border:0"></iframe></main>' }))
  await page.goto('/conversation')
  await page.evaluate(
    ({ text, args, context }) => {
      const frame = document.querySelector('iframe')!
      const w = window as unknown as { ask(method: string, params: object): Promise<object>; told: object[] }
      w.told = []
      const post = (message: object) => frame.contentWindow!.postMessage({ jsonrpc: '2.0', ...message }, '*')
      window.addEventListener('message', async ({ source, data }) => {
        if (source !== frame.contentWindow) return
        if (data.method === 'ui/initialize') post({ id: data.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: { serverTools: {}, updateModelContext: { text: {} } }, hostContext: context } })
        else if (data.method === 'ui/notifications/initialized') {
          post({ method: 'ui/notifications/tool-input', params: { arguments: args } })
          post({ method: 'ui/notifications/tool-result', params: await w.ask('tools/call', { name: 'show_map', arguments: args }) })
        } else if (data.method === 'ui/notifications/size-changed') frame.style.height = `${data.params.height}px`
        else if (data.method === 'ui/update-model-context') {
          w.told.push(data.params)
          post({ id: data.id, result: {} })
        } else if (data.method === 'tools/call') post({ id: data.id, result: await w.ask('tools/call', data.params) })
      })
      frame.srcdoc = text
    },
    { text: text.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${POLICY}">`), args, context },
  )
  return {
    calls,
    leave: () => (away = true),
    told: () => page.evaluate(() => (window as unknown as { told: { content: { text: string }[] }[] }).told),
    close: async () => {
      api.close()
      await gateway.close()
    },
  }
}

for (const theme of ['light', 'dark'])
  test(`the map in a conversation, ${theme}: draws, picks, keeps up, tells the assistant, with no WCAG A or AA violations`, async ({ page }, info) => {
    const found: Finding[] = []
    const host = await client(page, demo('factory'), {}, { theme, locale: 'en-US', displayMode: 'inline', availableDisplayModes: ['inline'] })
    const map = page.frameLocator('iframe')
    await expect(map.locator('[data-thing="CEL-4"]')).toBeVisible()
    await expect(map.locator('text', { hasText: 'Machining Hall' })).toBeVisible()
    // As high as what is in it: nothing is cut off and nothing scrolls.
    await expect.poll(() => map.locator('html').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)

    await press(map.locator('[data-thing="CEL-4"] .body'), info)
    await expect(map.getByRole('heading', { name: /CEL-4/ })).toBeVisible()
    await expect(map.getByText('Built today')).toBeVisible()
    await expect.poll(async () => (await host.told()).at(-1)?.content[0].text).toContain('has picked CEL-4 (Assembly cell)')
    // It asks again by itself, for the one picked too.
    const asked = host.calls.length
    await expect.poll(() => host.calls.length, { timeout: 12_000 }).toBeGreaterThan(asked)
    expect(host.calls.at(-1)).toMatchObject({ name: 'show_map', arguments: { thing: 'CEL-4' } })

    await audit(page.frames()[1] as unknown as Page, info, 'the map', found)
    expect(report(found)).toBe('')

    // What cannot be brought up to date says so, and stays.
    host.leave()
    await expect(map.getByText('not updating')).toBeVisible({ timeout: 12_000 })
    await expect(map.locator('[data-thing="CEL-4"]')).toBeVisible()
    await host.close()
  })

test('the map in a conversation opens a building at a storey, in the reader’s language', async ({ page }, info) => {
  const host = await client(page, demo('hospital'), {}, { theme: 'light', locale: 'zh-CN' })
  const map = page.frameLocator('iframe')
  await expect(map.locator('text.name', { hasText: 'Emergency' })).toBeVisible()
  await expect(map.getByText('个在其他楼层')).toBeVisible()
  const shown = map.getByLabel('显示范围')
  await shown.selectOption({ index: 2 })
  await expect(map.locator('text', { hasText: 'Ambulance Base' })).toHaveCount(0)
  if (!isPhone(info)) {
    await map.getByLabel('查找').fill('amb-1')
    await map.getByLabel('查找').press('Enter')
    await expect(map.getByRole('heading', { name: /AMB-1/ })).toBeVisible()
  }
  await host.close()
})

test('the map in a conversation goes to the storey of what it is to point out', async ({ page }) => {
  const host = await client(page, demo('hospital'), { thing: 'BED-01' }, { locale: 'en-US' })
  const map = page.frameLocator('iframe')
  await expect(map.locator('.picked[data-thing="BED-01"]')).toBeVisible()
  await expect(map.locator('text.name', { hasText: 'Wards' })).toBeVisible()
  await host.close()
})

test('the map in a conversation of more than it can list shows one place in full, and goes on when things go', async ({ page }, info) => {
  const { model, problems } = readModel({
    id: 'port',
    title: 'Port',
    places: [{ id: 'A', name: 'Stacks', origin: [0, 0], size: [100, 100] }, { id: 'B', name: 'Quay', origin: [110, 0], size: [100, 100] }],
    types: { box: { label: 'Box', size: [6, 3, 6], properties: { weight: { label: 'Weight', unit: 't' } } } },
    entities: [],
  })
  expect(problems).toEqual([])
  const gateway = createGateway({ model: model!, simulate: false })
  const box = (id: string, place: string, x: number, weight: number) => ({ id, type: 'box', place, pose: { x, z: 0 }, properties: { weight } })
  gateway.ingest([...Array.from({ length: 1000 }, (_, i) => box(`A${i}`, 'A', (i % 90) - 45, 1)), box('B1', 'B', -20, 7), box('B2', 'B', 20, 8)])
  const host = await client(page, gateway, {}, { locale: 'en-US' })
  const map = page.frameLocator('iframe')
  await expect(map.getByText('2 more not drawn')).toBeVisible()
  await expect(map.locator('[data-thing^="B"]')).toHaveCount(0)
  await map.getByLabel('Show', { exact: true }).selectOption('Quay')
  await expect(map.locator('[data-thing^="B"]')).toHaveCount(2)

  await press(map.locator('[data-thing="B1"] .body'), info)
  await expect(map.getByText('7 t')).toBeVisible()
  // The keyboard stays where it is while the figures change under it.
  const close = map.getByRole('button', { name: 'Close' })
  await close.focus()
  gateway.ingest([box('B1', 'B', -20, 9)])
  await expect(map.getByText('9 t')).toBeVisible({ timeout: 12_000 })
  await expect(close).toBeFocused()

  gateway.ingest([{ type: 'gone', id: 'B1' }])
  await expect(close).toBeHidden({ timeout: 12_000 })
  gateway.ingest([box('B3', 'B', 0, 1)])
  await expect(map.locator('[data-thing="B3"]')).toBeVisible({ timeout: 12_000 })
  await expect(map.getByText('not updating')).toBeHidden()
  // And back to all there is.
  await map.getByLabel('Show', { exact: true }).selectOption('Everything')
  await expect(map.locator('[data-thing="A5"]')).toBeAttached()
  await host.close()
})
