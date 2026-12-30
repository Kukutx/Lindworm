import { defineConfig } from 'vite'
import { mapPage } from './server/mapView/build.ts'

/** The MCP server as one file, with the page it shows a map on inside (server/mapView/). */
export default defineConfig({
  publicDir: false,
  plugins: [mapPage()],
  build: { ssr: 'server/mcp.ts', outDir: 'dist-mcp', emptyOutDir: true },
})
