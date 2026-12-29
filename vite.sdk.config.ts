import { defineConfig } from 'vite'

/**
 * The embedding SDK as one dependency-free module, written next to the app
 * so that any deployment of the view also serves the script that embeds it:
 *
 *   https://your-lindworm-host/sdk/lindworm-embed.js
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/sdk',
    emptyOutDir: true,
    lib: { entry: 'sdk/index.ts', formats: ['es'], fileName: () => 'lindworm-embed.js' },
  },
})
