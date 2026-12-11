import type { Page, Request } from '@playwright/test'
import { allowedIn, expect, test } from './fixtures'

// The check's own bookkeeping, in a page of its own (the test's page reports every message it sees).
test('a message allowed once a load is allowed again after a reload, not after the address changes in place', async ({ context, browserName }) => {
  const page = await context.newPage()
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }))
  const allowed = allowedIn(page, browserName, [{ text: /^probe$/, once: true, why: 'a test of the count' }])
  await page.goto('/blank')
  expect(allowed('probe')).toBe(true)
  expect(allowed('probe')).toBe(false)
  await page.evaluate(() => history.replaceState(null, '', '/blank?moved'))
  await page.waitForURL(/\?moved$/)
  expect(allowed('probe')).toBe(false)
  await page.reload()
  expect(allowed('probe')).toBe(true)
  await page.close()
})

test("a navigation request whose frame does not exist yet (a popup's first) neither throws nor counts as this page's load", ({ browserName }) => {
  let heard: ((r: Request) => void) | undefined
  const page = { on: (_: 'request', listener: (r: Request) => void) => (heard = listener), mainFrame: () => ({}) } as unknown as Page
  const allowed = allowedIn(page, browserName, [{ text: /^probe$/, once: true, why: 'a test of the count' }])
  expect(allowed('probe')).toBe(true)
  const early = { isNavigationRequest: () => true, frame: () => { throw new Error('Frame for this navigation request is not available') } } as unknown as Request
  expect(() => heard!(early)).not.toThrow()
  expect(allowed('probe')).toBe(false)
})
