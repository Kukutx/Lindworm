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
