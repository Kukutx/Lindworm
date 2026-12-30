import { defineConfig } from 'vitest/config'

// Nothing under test has a DOM: the logic needs none, and a component is drawn to a string.
const test = {
  environment: 'node' as const,
  // Node 26 has a localStorage that only warns without a file to keep it in; the code under test is
  // written for a browser without storage, so the tests run without it and without the warning.
  execArgv: ['--no-experimental-webstorage'],
  // A test keeps vitest's 5 s, so a hang shows soon. One that costs more by design says so itself: a file that
  // imports the component tree afresh to draw it (`vi.setConfig` at its top), a camera sweep (its own timeout).
}

/** The tests of what is drawn: the shell, and a domain's scene and panels. */
const VIEW = ['src/{app,components,embed,hooks,i18n,scene,store}/**/*.test.ts', 'src/domains/*/{panels,scene}/**/*.test.ts', 'src/domains/*/*.test.ts']

export default defineConfig({
  test: {
    projects: [
      // The shell shows a domain, whichever it is; its tests show the warehouse.
      { test: { ...test, name: 'view', include: VIEW, setupFiles: ['src/testing/warehouse.ts'] } },
      // The rest runs without any of it, as it does on a server.
      { test: { ...test, name: 'logic', setupFiles: ['src/testing/language.ts'], include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'sdk/**/*.test.ts', 'e2e/**/*.test.ts'], exclude: VIEW } },
    ],
  },
})
