import { defineConfig } from 'vite'

/**
 * The core and the gateway as one module for a program of one's own (server/portable.ts). It imports nothing, but for
 * `mqtt`, which it loads only where a source speaks it.
 */
export default defineConfig({
  publicDir: false,
  build: {
    target: 'es2023',
    outDir: 'dist-core',
    emptyOutDir: true,
    minify: false,
    lib: { entry: 'server/portable.ts', formats: ['es'], fileName: () => 'waretrack-core.js' },
    rolldownOptions: { external: ['mqtt'] },
  },
})
