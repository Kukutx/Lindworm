# WareTrack

[简体中文](README.zh-CN.md)

WareTrack is a 3D view of warehouse operations: five sites in one continuous yard, with trucks, forklifts,
dock bays and stock that move as the state behind them changes. It runs on a built-in demo simulation or
follows a logistics backend over a small HTTP contract. It is packaged as a module: it can be configured per
deployment, embedded in another product through an SDK, driven through a host API, and offered to an
assistant as a set of tools. It is built with React 19, TypeScript, React Three Fiber, three.js, Tailwind CSS
v4, Zustand and Vite. Every object in the scene is procedural geometry; there are no model files.

<!-- screenshots -->
![The yard, with the dock timeline open](docs/images/yard.jpg)

*The yard, with the dock timeline open.*

![Inside Northgate DC](docs/images/interior.jpg)

*Inside Northgate DC, drawn at true scale.*

![The network overview in the dark theme](docs/images/network-dark.jpg)

*The network overview in the dark theme.*

![The stand-in host page](docs/images/embed-demo.jpg)

*The stand-in host page (`/embed-demo.html`) driving the view through the SDK.*
<!-- /screenshots -->

## Use it as a module

There are three ways in, and one way to shape what a deployment shows.

| Way in | For | What you use |
| --- | --- | --- |
| Iframe and SDK | A product that wants the view on one of its pages | `embed(container, options)` or the `<ware-track>` element from `sdk/waretrack-embed.js` |
| Host API and tools | A host that drives the view, or lets an assistant drive it | `getState()`, `select()`, `command()` and the rest; `tools()` and `callTool()` for a language model |
| MCP server | An assistant with no view at all | `dist-mcp/mcp.js`, which talks to the backend contract |

**Configuration.** A deployment sets its brand name, signed-in user, site names, starting language and theme,
data source, trusted origins and feature switches in a `waretrack.config.json` beside `index.html`, with no
rebuild. Every panel and capability is a named feature that can be switched off; switching off `actions`
makes the view read-only. A URL can switch features off but never on.

Each of these is covered below in brief and in [docs/INTEGRATION.md](docs/INTEGRATION.md) in full.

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
| `http://localhost:5173/embed-demo.html` | A stand-in host page that embeds the view through the SDK |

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
Keyboard shortcuts are ignored while typing in a field or while Ctrl, Alt or Cmd is held. A control whose
feature is switched off is not there: under `?ui=compact`, for instance, there is no minimap, search or tour
button, and `M` and `T` do nothing.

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

To follow another backend, set `"source": "live"` and `"apiBase"` in the deployment config, or
`VITE_WORLD_SOURCE=live` and `VITE_API_BASE=https://host/api/v1` at build time, or add `?source=live` to the
URL. The contract, status codes, example payloads and how to write another transport are in
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-a-backend-contract); the same API is described in
[docs/openapi.yaml](docs/openapi.yaml), which a test checks against the code.

### Docker

The image builds the app and the reference backend and serves both from one port.

```bash
docker build -t waretrack .
docker run --rm -p 8787:8787 waretrack
```

The app is then at `http://localhost:8787/?source=live`. Without the parameter the same page runs the demo in
the browser. The build-time settings (`VITE_WORLD_SOURCE`, `VITE_API_BASE`, `VITE_EMBED_ORIGINS`) can be
passed with `--build-arg`. A deployment config can be mounted at `/app/dist/waretrack.config.json`. The image
does not contain the MCP server.

## Configure it

Settings come from four layers, each overriding the one before: built-in defaults, build-time variables, the
deployment's `waretrack.config.json` (or a `window.WARETRACK_CONFIG` object), and the URL.

```json
{
  "$schema": "./waretrack.config.schema.json",
  "brand": { "name": "Acme Yard" },
  "user": { "name": "Li Wei", "role": "Dispatch Lead" },
  "language": "zh",
  "source": "live",
  "features": { "tour": false, "actions": false },
  "sites": { "WH-01": { "name": "Riverside Hub" } },
  "embedOrigins": ["https://erp.example.com"]
}
```

Save it beside `index.html`; `public/waretrack.config.example.json` is a starting point and
`public/waretrack.config.schema.json` describes every field.

- **Features.** `topbar`, `search`, `notifications`, `account`, `kpi`, `detail`, `controls`, `minimap`,
  `tracker`, `operations`, `timeline`, `interior`, `tour`, `capture` and `actions` can each be switched off.
  `?ui=compact` and `?ui=none` are presets that leave only a few on.
- **Read-only.** With `actions` off, the action buttons are hidden and every command, from a button, the
  host API or a tool, answers `{ ok: false, reason: 'forbidden' }` without being sent. This is a setting of
  the view, not access control: a backend must enforce its own permissions.
- **The URL can only narrow.** `?features=-kpi,-actions` switches features off. Nothing in the URL can switch
  on a feature the deployment config switched off, ask for more interface than the deployment's `ui` preset
  draws, or name a trusted origin. A feature that is off is off for every caller, a host page and an
  assistant's tools included.

The details are in [docs/INTEGRATION.md](docs/INTEGRATION.md#configuration).

## Embed it

The view runs in an iframe. The SDK makes the frame and turns `postMessage` into promises and events. It is
one dependency-free ES module, built to `dist/sdk/waretrack-embed.js`, so a deployment of the view also
serves it at `/sdk/waretrack-embed.js`.

```html
<div id="yard" style="height: 480px"></div>

<script type="module">
  import { embed } from 'https://yard.example.com/sdk/waretrack-embed.js'

  const yard = embed(document.querySelector('#yard'), { src: 'https://yard.example.com/', ui: 'compact', site: 'WH-03' })
  await yard.ready

  const state = await yard.getState() // compact JSON summary: sites, docks, trucks, forklifts, alerts
  yard.on('selection', (ref) => console.log('the user selected', ref))
  await yard.select({ kind: 'truck', id: state.trucks[0].id })

  const result = await yard.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
  // { ok: true } or { ok: false, reason: 'not_found' | 'invalid_state' | 'invalid' | 'forbidden' | 'network' }
</script>
```

Or as markup, with the same module loaded:

```html
<ware-track src="https://yard.example.com/" ui="compact" site="WH-03" style="height: 480px"></ware-track>
```

In the page that runs the view itself, the same API is `window.WareTrack`.

Things to know:

- A host page on another origin is answered only if its origin is trusted: listed in `embedOrigins` in the
  deployment config, or in `VITE_EMBED_ORIGINS` at build time. Otherwise `ready` rejects after its timeout.
- The SDK ships without type declarations for now; the types are in `sdk/index.ts`.
- The reference server sends CORS headers for `/sdk/`, so a page on another origin can import the module
  from it. Behind another web server, add the header for that path or copy `waretrack-embed.js` into the host
  application.

`embed-demo.html` is a stand-in host application that uses the SDK: it embeds the view with `ui: 'compact'`,
switches sites, steps inside, changes theme and language, and lists trucks and alerts from `getState()`. It is
served at `/embed-demo.html`. Every option, method and event, the `<ware-track>` attributes and the
underlying `postMessage` protocol are in [docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding).

## Use it from an assistant

No assistant ships with WareTrack. Two things make adding one a small job.

**Tools in the view.** `tools()` returns the host API as tool definitions (a name, a description, a JSON
Schema, and an `effect` of `read`, `view` or `operation`), and `callTool(name, input)` runs one and answers in
a form that can go straight back to a model. There are twelve: `get_state`, `find`, `select`,
`clear_selection`, `go_to_site`, `show_network`, `enter_building`, `exit_building`, and the four operations
`set_dock_closed`, `set_truck_held`, `depart_truck_now` and `set_forklift_resting`. A host should ask a person
before running a tool whose effect is `operation`.

**An MCP server without a view.** `server/mcp.ts` offers the yard to any MCP client over stdio. It talks to
the backend contract, not to a browser.

```bash
npm run api          # a backend to talk to, in one terminal
npm run build:mcp    # writes dist-mcp/mcp.js
claude mcp add waretrack -- node /absolute/path/to/dist-mcp/mcp.js
```

Its tools are `get_yard_overview`, `list_trucks`, `find_free_docks` and the same four operations;
`--read-only` leaves the operations out, and `--api` points it at another backend.

A sketch of an assistant loop, the tool tables and the MCP details are in
[docs/INTEGRATION.md](docs/INTEGRATION.md#tools-for-an-assistant).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 (set `PORT` to change it), with the reference API at `/api/v1` |
| `npm run build` | Type-check, build the app and the demo host page into `dist/`, then build the SDK |
| `npm run build:sdk` | Build the embedding SDK into `dist/sdk/waretrack-embed.js` |
| `npm run build:api` | Bundle the standalone reference server into `dist-api/` |
| `npm run build:mcp` | Bundle the MCP server into `dist-mcp/mcp.js` |
| `npm run api` | Build and run the reference API alone on port 8787 |
| `npm run serve` | Build the app and the API and serve both from port 8787 |
| `npm run mcp` | Build and run the MCP server on stdio, for trying it by hand |
| `npm run typecheck` | `tsc -b` over the app, the SDK, the servers and the config files |
| `npm run lint` | oxlint |
| `npm test` | Vitest, once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run check` | Type-check, lint, test and build, in that order |
| `npm run preview` | Serve the built app with Vite's preview server (no API) |

The standalone server takes `--port` (or `PORT`, default 8787), `--static` (or `STATIC_DIR`) and
`CORS_ORIGIN` (default `*`). The MCP server takes `--api` (or `WARETRACK_API`, default
`http://localhost:8787/api/v1`) and `--read-only` (or `WARETRACK_READ_ONLY=1`).

## Project layout

```
src/
  app/            configuration (defaults, build, deployment config, URL) and the view-in-URL codec
  backend/        reference backend logic: the simulation published as contract messages
  components/
    ui/           panels: top bar and search, KPI cards, detail panel, operations panel and dock timeline,
                  notifications, camera controls, minimap, shipment tracker, toasts, frame-rate readout
    warehouse/    detail cards per entity type
  data/           client master data: sites and their yard layouts, carriers, products
  embed/          the host API (bridge.ts: window.WareTrack and postMessage) and its tools (tools.ts)
  hooks/          tour mode and interface scaling
  i18n/           t() and the Chinese dictionary
  protocol/       the backend contract (contract.ts: snapshot, stream messages, commands, Feed) and the
                  operation tools shared by the view and the MCP server (tools.ts)
  scene/          3D: canvas and frame loop, camera rig, procedural kit and models, buildings, materials
                  and decals, overlays
    interior/     the true-scale hall: floor plan and scene
  sim/            the world: state, simulation, sources and feeds, commands, alerts, bay history, search
                  (search.ts), wording
  store/          Zustand store for interface state
  types/          domain types
sdk/              the embedding SDK: embed(), WareTrackClient, the <ware-track> element
server/           HTTP face of the contract (routes, the Vite dev plugin, the standalone Node server and its
                  static-file resolution) and the MCP server (mcpCore.ts, mcp.ts)
public/           files served as they are: icons, the example deployment config and its JSON Schema
embed-demo.html   a stand-in host page that embeds the view through the SDK
docs/             architecture, integration guide, OpenAPI description, screenshots
```

How the pieces fit together is described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Status

Version 0.1.0, with the module packaging (configuration, SDK, tools, MCP server) not yet released; see
[CHANGELOG.md](CHANGELOG.md). The view works end to end in demo mode and against the reference backend. What
it is not, yet:

- The reference backend is a simulation. It has no authentication, no persistence and no real data.
- Site geometry (doors, bays, chargers) is client data in `src/data/sites.ts`; the contract does not carry it
  yet. Pallets in the yard and sea containers are seeded locally, not reported by a backend.
- Indoors, which truck a forklift serves and whether it is charging come from the live world. The path it
  drives between that truck's door and the racking is played out by the view and is illustrative.
- In live mode the dock timeline's history starts when the view connects. The demo back-fills a plausible
  morning.
- The client assumes one simulated minute per five real seconds between clock messages
  (`SECONDS_PER_SIM_MINUTE` in `src/sim/world.ts`).
- There is no history replay and no authentication or roles. The user shown in the top bar is a label from
  the configuration, and read-only mode is a setting of the view, not a permission. The mobile layout is
  basic.
- There is exactly one world per page, so one view per iframe. Two views on one host page are two iframes.
- The SDK ships no type declarations (`.d.ts`) yet.
- The MCP server is covered by unit tests and has been driven over stdio against the reference backend. It
  has not yet been tried inside Claude Desktop, Claude Code or Codex.
- The Docker image and the CI workflow have not been run yet.
- Frame rate has not been benchmarked across machines. Add `?stats` to the URL for a readout of frames per
  second, frame time, draw calls and triangles.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md); security notes
are in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Kukutx.
