import { defineConfig } from 'vitest/config'

// The logic under test (simulation, contract, sources, wording) has no DOM in it.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
