// @ts-check
// The settings the browser check builds and serves the app with (e2e/serve.mjs): Vite's defaults, without a
// contributor's .env files or VITE_* variables (VITE_WORLD_SOURCE=live would point the app at a backend that is not
// there), so the check sees what a plain build ships. Vite reads VITE_* from the environment as well as from the
// files, so they are dropped from `env` too.
/**
 * @param {string} outDir
 * @param {Record<string, string | undefined>} env
 */
export function checkBuild(outDir, env = process.env) {
  for (const key of Object.keys(env)) if (key.startsWith('VITE_')) delete env[key]
  return { envDir: /** @type {const} */ (false), logLevel: /** @type {const} */ ('warn'), build: { outDir, emptyOutDir: true } }
}
