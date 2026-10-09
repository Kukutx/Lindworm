# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-10-09

First public version.

### Added

#### Scene

- Five sites (depot, distribution centre, cold store, cross-dock, automated high-bay) on one continuous city
  grid, built entirely from procedural geometry with no model files.
- Trucks that arrive by road, check in at the gate, reverse onto a bay, are worked pallet by pallet and
  leave; forklifts that shuttle between door and trailer and return to their chargers.
- Staged pallets, sea containers, chargers, status lights over dock doors and chargers, and ambient traffic.
- A camera with fixed elevation, pan, zoom and turn, and two lenses with the same framing: narrow perspective
  and true isometric. Mouse, keyboard and touch (pan, pinch, twist) input.
- Step inside a building (double-click it, the site card button, the door button or `I`): a hall at true
  scale with racking filled from the site's stock, a door per dock, trucks backed up to the doors and
  forklifts working between door and racking.
- Light and dark themes for both the interface and the scene lighting.

#### Operations

- A demo simulation that makes every decision locally and can be paused or run at 1×, 2× or 4×.
- Operator actions from the detail cards: close or reopen a bay, hold or release a truck at the gate, send a
  part-worked truck away, stand a forklift down or put it back on call. Each reports whether it was accepted
  and, if not, why.
- Alerts derived from the state of the world: lost connection, held truck, stalled truck, closed bay,
  forklift battery, low stock, site nearly full. Thresholds are in `ALERT_RULES`.
- Dock visit history per bay, with an estimate of when each booked truck will occupy its bay.
- An activity feed worded on the client from event codes and parameters.

#### Interface

- Top bar with global search, site selector, clock and connection status, language and theme switches, and a
  bell with Alerts and Activity tabs.
- KPI cards, a detail card per entity type, a shipment tracker, and an operations panel with Docks,
  Forklifts, Trucks and Timeline tabs.
- Network overview with a live status card per site, and a minimap that can be clicked or dragged to fly.
- Deep links: the URL carries site, network view, selection, tab, lens and interior, and is kept up to date
  as the view changes.
- Tour mode, PNG screenshot of the scene, full screen, and an optional frame-rate readout (`?stats`).
- English and Simplified Chinese, with English strings as keys.
- Keyboard shortcuts for sites, overview, pan, zoom, turn, home, follow, minimap, lens, interior, tour, pause
  and search.

#### Integration

- A backend contract (`src/protocol/contract.ts`): a snapshot, a sequenced stream of whole-entity messages
  and four operator commands with accepted or rejected results.
- A live world source that follows a backend through a `Feed`, takes a fresh snapshot whenever the link comes
  up, ignores messages a snapshot already covers and replays those that arrived while it loaded.
- An HTTP feed (JSON snapshot, server-sent events, POST commands) selected with `?source=live` or
  `VITE_WORLD_SOURCE=live`, pointed at a backend with `VITE_API_BASE`.
- A reference backend that runs the simulation server-side and speaks the contract: mounted on the Vite dev
  server at `/api/v1`, and available as a standalone Node server (`npm run api`, `npm run serve`) with
  `--port`, `--static` and `CORS_ORIGIN`.
- An embed bridge: `window.WareTrack` in the page and the same calls over `postMessage` from a framing page
  whose origin is listed in `VITE_EMBED_ORIGINS`; `ready`, `selection`, `site` and `alerts` events; a compact
  `getState()` summary.
- `?ui=full`, `?ui=compact` and `?ui=none` to choose how much interface is drawn around the scene.
- `public/embed-demo.html`, a stand-in host application served at `/embed-demo.html` that frames the view and
  drives it over `postMessage`.
- Static-file serving in the standalone server that never leaves the served folder (`server/static.ts`).
- An OpenAPI 3.1 description of the reference API (`docs/openapi.yaml`).

#### Engineering

- Vitest suites for operator commands, the demo simulation, the live source and reference backend, alerts
  and bay history, the interior floor plan, the view-in-URL codec, the host API, static-file resolution in
  the reference server, and translation coverage.
- Production build split into app, vendor and three.js chunks.
- Type-checking with `tsc -b` across the app, the server and the config files; linting with oxlint;
  `npm run check` runs type-check, lint, tests and build.
- GitHub Actions workflow that type-checks, lints, tests and builds the app and the reference API.
- Dockerfile that builds the app and the reference backend and serves both from port 8787.
- Architecture, integration, contributing and security documentation; MIT license.
