import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConfig } from 'vite'
import { afterEach, expect, test } from 'vitest'
import { checkBuild } from './check-build.mjs'

const roots: string[] = []
afterEach(() => {
  delete process.env.VITE_PROBE_SHELL
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

test('the browser check builds without the .env files or VITE_* variables of the machine it runs on', async () => {
  const root = mkdtempSync(join(tmpdir(), 'check-build-'))
  roots.push(root)
  writeFileSync(join(root, '.env'), 'VITE_PROBE_FILE=from-file\n')
  process.env.VITE_PROBE_SHELL = 'from-shell'

  const settings = checkBuild(join(root, 'out'))
  const config = await resolveConfig({ ...settings, root, configFile: false }, 'build', 'production')

  expect(config.env.VITE_PROBE_FILE).toBeUndefined()
  expect(config.env.VITE_PROBE_SHELL).toBeUndefined()
  expect(process.env.VITE_PROBE_SHELL).toBeUndefined()
  expect(config.env.MODE).toBe('production')
})
