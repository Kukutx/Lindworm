# WareTrack

[简体中文](README.zh-CN.md)

WareTrack is a 3D view of warehouse operations: five sites in one continuous yard, with trucks, forklifts,
dock bays and stock that move as the state behind them changes. It runs on a built-in demo simulation or
follows a logistics backend over a small HTTP contract, and it can be embedded in another product and driven
through a host API. It is built with React 19, TypeScript, React Three Fiber, three.js, Tailwind CSS v4,
Zustand and Vite. Every object in the scene is procedural geometry; there are no model files.

<!-- screenshots -->
## Screenshots

Images go in `docs/images/`. None are checked in yet.
<!-- /screenshots -->

## What you can do

- **Watch the yard.** Five sites share one city grid. Trucks arrive by road, check in at the gate, reverse
  onto a bay, are loaded or unloaded pallet by pallet by forklifts, and leave. Forklifts return to their
  chargers when the work is done.
- **Step inside a building.** The yard draws buildings as miniatures so that five sites fit on one screen.
  Inside, a hall is drawn at true scale: racking filled according to the site's stock, a door for every dock,
  trucks backed up to the doors and forklifts working between them.
- **Act as the operator.** Close or reopen a bay, hold a truck at the gate and release it, send a part-worked
  truck away, stand a forklift down to recharge. A button stays busy until the owner of the state has
  answered; a refusal is shown as a message that says why, and an accepted action appears in the scene and in
  the activity feed.
- **See what needs attention.** Alerts are derived from the state of the world (held trucks, stalled bays,
  low batteries, low stock, full sites, a lost connection) and clear by themselves.
- **Read the dock timeline.** Per bay: who was there, who is there now and until about when, who is booked
  next.
- **Move around.** Network overview with a live status card per site, a minimap, global search, and a camera
  with a perspective and a true isometric lens.
- **Share a view.** The address bar always describes the current view (site, selection, tab, lens, interior),
  so a link reopens it.
- **Leave it running.** Tour mode visits the network and each site in turn until someone touches the view.
- **Screenshot** the scene as a PNG, switch between **light and dark**, and between **English and 中文**.
- **Touch.** One finger pans; two fingers pinch to zoom and twist to turn.

## Quick start

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

| URL | What runs |
| --- | --- |
| `http://localhost:5173/` | The demo: the simulation runs in the browser |
| `http://localhost:5173/?source=live` | The same view following the reference backend that the dev server mounts at `/api/v1` |

Open the live URL in two tabs and both show the same yard, because the simulation then runs on the server.

## Controls

| Input | Action |
| --- | --- |
| Drag, arrow keys | Pan |
| Wheel, `+` / `-` | Zoom |
| Right-drag, Shift-drag, `Q` / `E`, rotate buttons | Turn the scene (elevation is fixed) |
| One finger; two fingers | Pan; pinch to zoom and twist to turn |
| Click an object | Select it: detail card, world label, camera glide |
| Double-click a building | Step inside it |
| Double-click anything else | Zoom in on it |
| Click open ground, `Esc` | Clear the selection. With nothing selected inside a building, `Esc` steps back out |
| Arrow button on a truck or forklift card, `F` | Follow it (in the yard) |
| `1`–`5`, `0` | Jump to a site, or to the network overview |
| `H`, home button | Home view of the active site |
| `I`, door button, "Step inside" on the site card | Step inside the active site's building, and back out to the yard |
| `T`, play button | Start or stop the tour. Any other key, click or wheel movement also stops it |
| `Space`, speed buttons | Pause or resume the demo, or run it at 1×, 2× or 4×. Not available in live mode |
| `M` | Show or hide the network minimap (click or drag on it to fly there) |
| `P`, lens button | Switch between the perspective lens and true isometric |
| `/` | Focus the search box; `↑` `↓` `Enter` choose a result, `Esc` leaves it |
| Camera button | Save a PNG of the scene |
| Full-screen button | Enter or leave full screen |

Selectable: sites, dock bays, trucks, forklifts, pallets, chargers and sea containers. Hovering a row in the
operations panel highlights the same object in the scene. The bell opens the alerts and the activity feed.
Keyboard shortcuts are ignored while typing in a field or while Ctrl, Alt or Cmd is held.

## Run it against a backend

Everything on screen reads one `world` object; a `WorldSource` is the only thing that writes it. In live mode
the source follows a backend that implements three endpoints:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/snapshot` | Full business state, taken on connect and after every reconnect |
| `GET /api/v1/stream` | Server-sent events: one whole-entity JSON message per change, each with a rising `seq` |
| `POST /api/v1/commands` | An operator command; the answer says whether it was accepted, the change arrives on the stream |

The backend reports business state only (which truck is at which dock, how many pallets are done, whether a
bay is closed). It never sends coordinates; the client animates vehicles until the picture matches.

```bash
npm run api      # reference API alone on http://localhost:8787/api/v1
npm run serve    # reference API plus the built app: http://localhost:8787/?source=live
```

To follow another backend, set `VITE_WORLD_SOURCE=live` and `VITE_API_BASE=https://host/api/v1` at build
time, or add `?source=live` to the URL. The contract, status codes, example payloads and how to write another
transport are in [docs/INTEGRATION.md](docs/INTEGRATION.md); the same API is described in
[docs/openapi.yaml](docs/openapi.yaml).

### Docker

The image builds the app and the reference backend and serves both from one port.

```bash
docker build -t waretrack .
docker run --rm -p 8787:8787 waretrack
```

The app is then at `http://localhost:8787/?source=live`. Without the parameter the same page runs the demo in
the browser. The build-time settings (`VITE_WORLD_SOURCE`, `VITE_API_BASE`, `VITE_EMBED_ORIGINS`) can be
passed with `--build-arg`.

## Embed it

`?ui=compact` draws the scene with the detail card and camera controls; `?ui=none` draws the scene alone. A
host page drives the view through one API, either directly or over `postMessage`.

From a page that frames the view:

```html
<iframe id="yard" src="https://waretrack.example.com/?ui=compact&site=WH-03"></iframe>
<script>
  const origin = 'https://waretrack.example.com'
  const frame = document.getElementById('yard')
  let id = 0
  const call = (method, ...params) => frame.contentWindow.postMessage({ waretrack: 1, id: ++id, method, params }, origin)

  window.addEventListener('message', (e) => {
    if (e.origin !== origin || e.data?.waretrack !== 1) return
    if (e.data.event === 'ready') call('getState')
    else if (e.data.event) console.log(e.data.event, e.data.data) // selection, site, alerts
    else console.log(e.data.id, e.data.ok ? e.data.result : e.data.error)
  })
</script>
```

In the same page:

```js
const wt = window.WareTrack
const state = wt.getState() // compact JSON summary: sites, docks, trucks, forklifts, alerts
wt.select({ kind: 'truck', id: state.trucks[0].id })
const result = await wt.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
// { ok: true } or { ok: false, reason: 'not_found' | 'invalid_state' | 'invalid' | 'network' }
```

A framing page on another origin is only answered if that origin was listed in `VITE_EMBED_ORIGINS` when the
view was built. The `ready` event reaches a cross-origin parent only when exactly one origin is listed; the
general handshake, every method, the events and the deep-link parameters are in
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding).

A worked example ships with the app: `public/embed-demo.html` is a stand-in host application, served at
`/embed-demo.html` (`http://localhost:5173/embed-demo.html` in development). It frames the view with
`?ui=compact`, drives it over `postMessage` (sites, network, selection, step inside, theme, language) and
lists trucks and alerts from `getState()`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 (set `PORT` to change it), with the reference API at `/api/v1` |
| `npm run build` | Type-check, then build the app into `dist/` |
| `npm run build:api` | Bundle the standalone reference server into `dist-api/` |
| `npm run api` | Build and run the reference API alone on port 8787 |
| `npm run serve` | Build both and serve the app and the API from port 8787 |
| `npm run typecheck` | `tsc -b` over the app, the server and the config files |
| `npm run lint` | oxlint |
| `npm test` | Vitest, once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run check` | Type-check, lint, test and build, in that order |
| `npm run preview` | Serve the built app with Vite's preview server (no API) |

The standalone server takes `--port` (or `PORT`, default 8787), `--static` (or `STATIC_DIR`) and
`CORS_ORIGIN` (default `*`).

## Project layout

```
src/
  app/            start-up settings read from the URL and the build, and the view-in-URL codec
  backend/        reference backend logic: the simulation published as contract messages
  components/
    ui/           panels: top bar and search, KPI cards, detail panel, operations panel and dock timeline,
                  notifications, camera controls, minimap, shipment tracker, toasts, frame-rate readout
    warehouse/    detail cards per entity type
  data/           client master data: sites and their yard layouts, carriers, products
  embed/          the host API: window.WareTrack and the postMessage protocol
  hooks/          tour mode and interface scaling
  i18n/           t() and the Chinese dictionary
  protocol/       the backend contract: snapshot, stream messages, commands, the Feed interface
  scene/          3D: canvas and frame loop, camera rig, procedural kit and models, buildings, materials
                  and decals, overlays
    interior/     the true-scale hall: floor plan and scene
  sim/            the world: state, simulation, sources and feeds, commands, alerts, bay history, wording
  store/          Zustand store for interface state
  types/          domain types
server/           HTTP face of the contract: routes, the Vite dev plugin, the standalone Node server and its
                  static-file resolution
public/           files served as they are: icons and embed-demo.html, a stand-in host page for the embed API
docs/             architecture, integration guide, OpenAPI description
```

How the pieces fit together is described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Status

Version 0.1.0. The view works end to end in demo mode and against the reference backend. What it is not, yet:

- The reference backend is a simulation. It has no authentication, no persistence and no real data.
- Site geometry (doors, bays, chargers) is client data in `src/data/sites.ts`; the contract does not carry it
  yet. Pallets in the yard and sea containers are seeded locally, not reported by a backend.
- Indoors, which truck a forklift serves and whether it is charging come from the live world. The path it
  drives between that truck's door and the racking is played out by the view and is illustrative.
- In live mode the dock timeline's history starts when the view connects. The demo back-fills a plausible
  morning.
- The client assumes one simulated minute per five real seconds between clock messages
  (`SECONDS_PER_SIM_MINUTE` in `src/sim/world.ts`).
- There is no history replay and no authentication or roles; the signed-in user in the top bar is a
  placeholder. The mobile layout is basic.
- Frame rate has not been benchmarked across machines. Add `?stats` to the URL for a readout of frames per
  second, frame time, draw calls and triangles.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md); security notes
are in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Kukutx.
