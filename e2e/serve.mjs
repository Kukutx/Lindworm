// The browser check's server (playwright.config.ts): the app built with the default settings, then served until the
// run ends. A contributor's .env files and VITE_* variables are left out (VITE_WORLD_SOURCE=live would point the app
// at a backend that is not there), so the check sees what a plain build ships.
// Usage: node e2e/serve.mjs <outDir> <port>
import { build, preview } from 'vite'

const [outDir, port] = process.argv.slice(2)
if (!outDir || !Number(port)) throw new Error('usage: node e2e/serve.mjs <outDir> <port>')

for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key]
const settings = { envDir: false, logLevel: 'warn', build: { outDir, emptyOutDir: true } }
await build(settings)
await preview({ ...settings, preview: { host: '127.0.0.1', port: Number(port), strictPort: true } })
