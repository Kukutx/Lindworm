import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig, devices, type Project } from '@playwright/test'

/**
 * `npm run check:browsers`: the app built and served on its own port, then checked in Chromium, Firefox and
 * WebKit, on a desktop and on a phone, one browser at a time (see CONTRIBUTING.md).
 */

// The machine may be shared: the runner and the server it starts run below normal priority, and the browsers start
// so (child processes inherit it), though on Windows Chrome and Firefox may set their page processes back to normal.
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)
} catch {
  // Not allowed here; run at the priority given.
}

const port = Number(process.env.CHECK_PORT) || 4179
const out = 'dist-browsers'

/** The installed Google Chrome, if any: used rather than downloading Playwright's own Chromium. */
function installedChrome() {
  const places =
    process.platform === 'win32'
      ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((dir) => path.join(dir!, 'Google/Chrome/Application/chrome.exe'))
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/opt/google/chrome/chrome']
  return places.some((p) => fs.existsSync(p))
}

/**
 * Without a GPU Chromium draws with SwiftShader, at half the pace of Mesa's renderer: slow enough for whole tests to run
 * out of time on a small machine. CHECK_GL=system has it draw with the system's, which takes a display (`--headed`).
 */
const systemGl = process.env.CHECK_GL === 'system' ? { launchOptions: { args: ['--use-angle=gl', '--ignore-gpu-blocklist'] } } : {}

const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }
// Firefox has no mobile emulation; with touch on and the phone's size it still takes the phone layout.
const phone = (firefox: boolean) => ({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: !firefox, hasTouch: true })

const engines: { name: string; browser: Project['use'] }[] = [
  { name: 'chromium', browser: { ...devices['Desktop Chrome'], ...(installedChrome() ? { channel: 'chrome' } : {}), ...systemGl } },
  { name: 'firefox', browser: devices['Desktop Firefox'] },
  { name: 'webkit', browser: devices['Desktop Safari'] },
]

export default defineConfig({
  testDir: 'e2e',
  // The *.test.ts files there are unit tests of the check's own tooling, run by vitest.
  testMatch: '*.spec.ts',
  // One browser at a time, each project's tests in order.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['./e2e/summary.ts']],
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    locale: 'en-US',
    colorScheme: 'light',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  projects: engines.flatMap(({ name, browser }) => [
    { name: `${name}-desktop`, use: { ...browser, ...desktop } },
    { name: `${name}-phone`, use: { ...browser, ...phone(name === 'firefox') } },
  ]),
  // Built from the working tree into a folder of its own, with the default settings (e2e/serve.mjs), served, and
  // stopped when the run ends, failed or not.
  webServer: {
    command: `node e2e/serve.mjs ${out} ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
