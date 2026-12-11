// The browser check's server (playwright.config.ts): the app built with the settings in e2e/check-build.mjs, then
// served until the run ends.
// Usage: node e2e/serve.mjs <outDir> <port>
import { build, preview } from 'vite'
import { checkBuild } from './check-build.mjs'

const [outDir, port] = process.argv.slice(2)
if (!outDir || !Number(port)) throw new Error('usage: node e2e/serve.mjs <outDir> <port>')

const settings = checkBuild(outDir)
await build(settings)
await preview({ ...settings, preview: { host: '127.0.0.1', port: Number(port), strictPort: true } })
