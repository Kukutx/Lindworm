import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { repaintDecals } from './scene/materials'
import { httpFeed } from './sim/feeds'
import { seedHistory } from './sim/history'
import { createLiveSource, setWorldSource, worldSource } from './sim/source'

// The built-in demo runs by default. `?source=live` (or VITE_WORLD_SOURCE=live)
// follows a backend that speaks the contract in `src/protocol/contract.ts`;
// in development the Vite server itself provides one at /api/v1.
const wantsLive = new URLSearchParams(location.search).get('source') === 'live' || import.meta.env.VITE_WORLD_SOURCE === 'live'
if (wantsLive) setWorldSource(createLiveSource(httpFeed(import.meta.env.VITE_API_BASE || '/api/v1')))
worldSource().start()
// The demo opens mid-morning, so give its bays a morning to look back on.
if (!worldSource().live) seedHistory()

// Signage and liveries are painted onto canvases with the brand face. Give it
// a moment to arrive so the first frame is right; if it turns up later (slow
// network, background tab) the decals are simply repainted.
const fonts = Promise.all([
  document.fonts.load('700 32px "Inter Variable"'),
  document.fonts.load('500 32px "Inter Variable"'),
  document.fonts.load('800 32px "Inter Variable"'),
])
const patience = new Promise((resolve) => setTimeout(resolve, 1200))
const start = document.visibilityState === 'hidden' ? Promise.resolve() : Promise.race([fonts, patience])

start.then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
fonts.then(repaintDecals).catch(() => {})
