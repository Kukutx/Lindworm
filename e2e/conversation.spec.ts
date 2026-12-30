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

async function client(page: Page, model: string, args: object, context: object) {
  const gateway = createGateway({ model: readModel(JSON.parse(readFileSync(`src/domains/model/models/${model}.json`, 'utf8'))).model! })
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
    const host = await client(page, 'factory', {}, { theme, locale: 'en-US', displayMode: 'inline', availableDisplayModes: ['inline'] })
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
  const host = await client(page, 'hospital', {}, { theme: 'light', locale: 'zh-CN' })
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
