import { defineConfig } from 'vitest/config'

// The logic under test (simulation, contract, sources, wording, the reference server) has no DOM in it.
export default defineConfig({
  test: {
    environment: 'node',
    // Node 26 has a localStorage that only warns without a file to keep it in; the code under test is
    // written for a browser without storage, so the tests run without it and without the warning.
    execArgv: ['--no-experimental-webstorage'],
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'sdk/**/*.test.ts', 'e2e/**/*.test.ts'],
    // A test keeps vitest's 5 s, so a hang shows soon. One that costs more by design says so itself: a file that
    // imports the component tree afresh to draw it (`vi.setConfig` at its top), a camera sweep (its own timeout).
  },
})
