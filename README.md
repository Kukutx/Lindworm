# Lindworm

[简体中文](README.zh-CN.md)

**[Open the live demo](https://kukutx.github.io/Lindworm/)**: the warehouse, [a factory](https://kukutx.github.io/Lindworm/?domain=factory), [a campus microgrid](https://kukutx.github.io/Lindworm/?domain=microgrid), [a hospital](https://kukutx.github.io/Lindworm/?domain=hospital), [a city district](https://kukutx.github.io/Lindworm/?domain=city), [a home](https://kukutx.github.io/Lindworm/?domain=home), [the middle of Bologna](https://kukutx.github.io/Lindworm/?domain=bologna) · [The same
view inside another product's page](https://kukutx.github.io/Lindworm/embed-demo.html)

Lindworm shows an operation as a live 3D scene: its places, the things in them, what state each is in and what needs
attention. It runs on a built-in demo or follows the systems that know how things really are.

What it shows is a **domain**. The warehouse is the one it comes with in code: sites in one continuous yard, with
trucks, forklifts, dock bays and stock. Any other business is described by a **model file**, JSON that says what there
is, how it looks, what is known of each thing, how it behaves and what to watch for; a factory, a campus microgrid,
a hospital of three storeys, a city district and a home are included, and the middle of Bologna, 17,000 buildings from open maps and the city's survey. The interface, alerts, replay, what-if projections, host API and assistant tools are the same for all of
them.

It is packaged as a module: configured per deployment, embedded through an SDK, driven through a host API, and offered
to an assistant as a set of tools. It is built with React 19, TypeScript, React Three Fiber, three.js, Tailwind CSS v4,
Zustand and Vite. Every object in the scene is procedural geometry; there are no 3D model files.

The name comes from the Danish tale of King Lindworm, in which a queen bears twins, one a serpent and one a man: two of one
origin, as a place and its digital twin are.

**What it is not by itself:** a digital twin of a particular place. What it comes with is invented, but for Bologna, whose
buildings, parks and schools are real, with the free spaces of three car parks live from the city's open data. It becomes one when it is given the layout of a real place and connected to real data, for which the contract, the gateway and the
model file are there.

<!-- screenshots -->
![The middle of Bologna, with a building tried out in the sun study](docs/images/bologna.jpg)

*The middle of Bologna from open maps and the city's survey, with the sun a planned building would take from the ground (`?domain=bologna`).*

![The yard, with the dock timeline open](docs/images/yard.jpg)

*The yard, with the dock timeline open.*

![Inside Northgate DC](docs/images/interior.jpg)

*Inside Northgate DC, drawn at true scale.*

![The network overview in the dark theme](docs/images/network-dark.jpg)

*The network overview in the dark theme.*

![The stand-in host page](docs/images/embed-demo.jpg)

*The stand-in host page (`/embed-demo.html`) driving the view through the SDK.*

![The factory, drawn from a model file](docs/images/factory.jpg)

*The factory, drawn from a model file (`?domain=factory`).*

![The campus microgrid, with a what-if](docs/images/microgrid.jpg)

*The campus microgrid, with a what-if (`?domain=microgrid`).*
<!-- /screenshots -->

## Another business is another file

| | Warehouse | A model |
| --- | --- | --- |
| Described by | Code in `src/domains/warehouse` | A JSON file: [docs/MODELS.md](docs/MODELS.md) |
| Sites | Five built in; more from the config file | In the file |
| Follows a backend by | [Its contract](docs/INTEGRATION.md#part-a-backend-contract), version 1 | A gateway that takes in reports, asks existing APIs or listens to WebSockets and MQTT, and finds devices that describe themselves ([docs/MODELS.md](docs/MODELS.md#connect-it-to-real-systems)), or contract version 2 directly |
| Try it | `/` | `/?domain=factory`, `/?domain=microgrid`, `/?domain=hospital`, `/?domain=city`, `/?domain=home`, `/?domain=bologna` |

A business that needs a scene or cards of its own is a third kind of domain in code; the shell reaches every domain
through one interface, `Domain` in `src/domain/types.ts`.

## Use it as a module

There are four ways in, and one way to shape what a deployment shows.

| Way in | For | What you use |
| --- | --- | --- |
| Iframe and SDK | A product that wants the view on one of its pages | `embed(container, options)` or the `<lindworm-view>` element from `sdk/lindworm-embed.js` |
| Host API and tools | A host that drives the view, or lets an assistant drive it | `getState()`, `select()`, `command()` and the rest; `tools()` and `callTool()` for a language model |
| MCP server | An assistant with no view at all | `dist-mcp/mcp.js`, which talks to the warehouse's backend or to a model's gateway |
| Portable core | A server or a worker of your own, in Node, Deno or Bun | `dist-core/lindworm-core.js`: models, simulation, recordings and the gateway ([docs/MODELS.md](docs/MODELS.md#put-it-into-a-program-of-your-own)) |

**Configuration.** A deployment sets the business shown, its brand name, signed-in user, sites, starting language and theme,
data source, trusted origins and feature switches in a `lindworm.config.json` beside `index.html`, with no
rebuild. Every panel and capability is a named feature that can be switched off; switching off `actions`
makes the view read-only. A URL can switch features off but never on.

**Extension.** In the same config file a deployment can lay out warehouse sites of its own and add carriers,
products, further languages, rewording and alert thresholds. With a small script it
can add alert rules, assistant tools and sections of its own on the cards. What can
and cannot be extended without changing the source is in [docs/EXTENDING.md](docs/EXTENDING.md).

Each of these is covered below in brief and in [docs/INTEGRATION.md](docs/INTEGRATION.md) in full.

## What you can do

In the warehouse; a model has the same but for halls, the dock timeline and the shipment tracker.

- **Watch the yard.** Five sites share one city grid. Trucks arrive by road, check in at the gate, reverse
  onto a bay, are loaded or unloaded pallet by pallet by forklifts, and leave. Forklifts return to their
  chargers when the work is done.
- **Step inside a building.** The yard draws buildings as miniatures so that five sites fit on one screen.
  Inside, a hall is drawn at true scale: racking filled according to the site's stock, a door for every dock,
  trucks backed up to the doors and forklifts working between them. A pick there is marked as in the yard,
  and a forklift out of sight among the racks shows through them as a faint box.
- **Act as the operator.** Close or reopen a bay, hold a truck at the gate and release it, send a part-worked
  truck away, send a forklift to charge until full. A button stays busy until the owner of the state has
  answered; a refusal is shown as a message that says why, and an accepted action appears in the scene and in
  the activity feed.
- **See what needs attention.** Alerts are derived from the state of the world (held and late trucks, stalled bays,
  low batteries, low stock, full sites, a lost connection) and clear by themselves.
- **Read the dock timeline.** Per bay: who was there, who is there now and until about when, who is booked
  next.
- **Go back in time.** The view keeps what it has watched, about half an hour of it. Replay it with `R`, at any speed,
  save it as a file and open it elsewhere. A model's gateway keeps a day by default, over restarts too.
- **See where it has been busy.** `B` lays on the ground how often something came by each spot, or for how long something was there,
  of all that moves or of one kind, and names the busiest spots. Open a gateway's record first, and it is of the whole day.
- **Ask what if.** Change an assumption (arrivals, forklifts, line speed, sunshine) with `W` and see the figures run
  forward from now beside those with everything as it is. An estimate, and the card says what it rests on.
- **Look at the sun.** Where the place on the earth is known, `S` shows light and shadow at any hour of any day, counts the hours of
  sun, and tries out a building: what it would take from the ground around it ([docs/CITIES.md](docs/CITIES.md)).
- **Move around.** Network overview with a live status card per site, a minimap, global search, and a camera
  with a perspective and a true isometric lens.
- **Share a view.** The address bar always describes the current view (site, selection, tab, lens, interior),
  so a link reopens it.
- **Leave it running.** Tour mode visits the network and each site in turn until someone touches the view.
- **Screenshot** the scene as a PNG, switch between **light and dark**, and between **English, 中文 and Italiano**.
- **Touch.** One finger pans; two fingers zoom, turn and pan, and the ground between them stays under them.

What the view does for itself:

- **It adapts its cost to the device.** Three rendering tiers trade shadow quality and resolution for frame
  rate, and by default a governor moves between them according to how long frames are taking. Rendering
  stops while the view is off screen. See [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
- **It says what is wrong.** A browser without WebGL gets an explanation instead of a blank rectangle. A
  scene that fails is replaced by a notice with a "Try again" button. A lost graphics context is covered with
  "Restoring the 3D view…" and picked up again when the browser restores it.
- **It respects reduced motion, the keyboard and contrast.** With the system's reduced-motion setting on, the
  camera cuts instead of gliding, panels and pulses do not animate, lights in the scene stay lit instead of
  flashing, pins do not bob, and the tour does not drift. Keyboard focus is always visible, and `?` opens a
  list of the shortcuts that keeps focus inside it until it is closed. Text reads at 4.5:1 or better in both
  themes (WCAG AA), checked by a test against the stylesheet.

## Quick start

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

| URL | What runs |
| --- | --- |
| `http://localhost:5173/` | The demo: the simulation runs in the browser |
| `http://localhost:5173/?domain=factory`, `?domain=microgrid`, `?domain=hospital`, `?domain=city`, `?domain=home` | The five models, simulated by their own formulas; add `&source=live` to follow the dev server's gateway |
| `http://localhost:5173/?domain=bologna` | The middle of Bologna, with three car parks live; nothing of it is simulated |
| `http://localhost:5173/?source=live` | The same view following the reference backend that the dev server mounts at `/api/v1` |
| `http://localhost:5173/embed-demo.html` | A stand-in host page that embeds the view through the SDK |

Open the live URL in two tabs and both show the same yard, because the simulation then runs on the server.

## Controls

| Input | Action |
| --- | --- |
| Drag, arrow keys | Pan |
| Wheel; `+` / `-` | Zoom to the pointer; about the middle |
| Right-drag, Shift-drag, `Q` / `E`, rotate buttons | Turn the scene (elevation is fixed); `Q`, `E` and the buttons turn about the selection, which stays in place |
| One finger; two fingers | Pan; pinch to zoom and twist to turn |
| Click an object | Select it: detail card, world label, camera glide |
| Double-click a building | Step inside it |
| Double-click anything else | Zoom in on it |
| Click open ground, `Esc` | Clear the selection. With nothing selected inside a building, `Esc` steps back out |
| Arrow button on a truck or forklift card, `F` | Follow it, in the yard and inside a building; moving the view stops it |
| `1`–`9`, `0` | Jump to the first to ninth site of the deployment, or to the network overview |
| `R` | Show the past, or come back to now |
| `W` | Try a what-if |
| `H`, home button | Home view of the active site; inside a building, the hall as you stepped in, keeping the selection |
| `I`, door button, "Step inside" on the site card | Step inside the active site's building, and back out to the yard |
| `PageUp`, `PageDown`, the switch at the left | Show a building's storey above or below; past the highest or the lowest, the whole building |
| `T`, play button | Start or stop the tour. Any other key, click or wheel movement also stops it |
| `Space`, speed buttons | Pause or resume the demo, or run it at 1×, 2× or 4×. Not available in live mode |
| `M` | Show or hide the network minimap (click or drag on it to fly there) |
| `P`, lens button | Switch between the perspective lens and true isometric |
| `/` | Focus the search box; `↑` `↓` `Enter` choose a result; `Esc` clears it, a second `Esc` leaves it |
| `?` | Show or hide a card listing the keyboard shortcuts this deployment offers. `Esc` or a click outside closes it |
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
bay is closed); the client animates vehicles until the picture matches. A backend that knows where its vehicles are may
report their positions, and they are drawn there.

```bash
npm run api      # reference API alone on http://localhost:8787/api/v1
npm run serve    # reference API plus the built app: http://localhost:8787/?source=live
```

For a model, the standalone server runs a gateway: `npm run api -- --twin plant.json`. See
[docs/MODELS.md](docs/MODELS.md#connect-it-to-real-systems), and [examples/wyvern](examples/wyvern) for one with a broker
and sensors, started with one command, or [examples/tracking](examples/tracking) for people and forklifts followed by cameras or tags.

To follow another backend, set `"source": "live"` and `"apiBase"` in the deployment config, or
`VITE_WORLD_SOURCE=live` and `VITE_API_BASE=https://host/api/v1` at build time, or add `?source=live` to the
URL. The contract, status codes, example payloads and how to write another transport are in
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-a-backend-contract); the same API is described in
[docs/openapi.yaml](docs/openapi.yaml), which a test checks against the code.

### Docker

The image builds the app and the reference backend and serves both from one port.

```bash
docker build -t lindworm .
docker run --rm -p 8787:8787 lindworm
```

The app is then at `http://localhost:8787/?source=live`. Without the parameter the same page runs the demo in
the browser. The build-time settings (`VITE_WORLD_SOURCE`, `VITE_API_BASE`, `VITE_EMBED_ORIGINS`) can be
passed with `--build-arg`. A deployment config can be mounted at `/app/dist/lindworm.config.json`. To say
who may put the app in a frame, pass a CSP source list at run time:
`docker run -e FRAME_ANCESTORS="'self' https://erp.example.com" -p 8787:8787 lindworm`. The image does not
contain the MCP server.

Outside a container the server listens on this machine only. The image has to listen on every interface of
the container, so `-p 8787:8787` also publishes it to the network; use `-p 127.0.0.1:8787:8787` to keep it on
your machine.

## Configure it

Settings come from four layers: built-in defaults, build-time variables, the deployment's
`lindworm.config.json` (or a `window.LINDWORM_CONFIG` object), and the URL. Each overrides the one before,
except that the URL may only narrow what the deployment allows.

```json
{
  "$schema": "./lindworm.config.schema.json",
  "brand": { "name": "Acme Yard" },
  "user": { "name": "Li Wei", "role": "Dispatch Lead" },
  "language": "zh",
  "source": "live",
  "features": { "tour": false, "actions": false },
  "sites": { "WH-01": { "name": "Riverside Hub" } },
  "embedOrigins": ["https://erp.example.com"]
}
```

Save it beside `index.html`; `public/lindworm.config.example.json` is a starting point and
`public/lindworm.config.schema.json` describes every field.

- **Features.** `topbar`, `search`, `notifications`, `account`, `kpi`, `detail`, `controls`, `minimap`,
  `tracker`, `operations`, `timeline`, `interior`, `tour`, `capture`, `replay`, `trail`, `busy`,
  `whatIf`, `sun` and `actions` can each be switched off.
  `?ui=compact` and `?ui=none` are presets that leave only a few on.
- **Read-only.** With `actions` off, the action buttons are hidden and every command, from a button, the
  host API or a tool, answers `{ ok: false, reason: 'forbidden' }` without being sent. This is a setting of
  the view, not access control: a backend must enforce its own permissions.
- **The URL can only narrow.** `?features=-kpi,-actions` switches features off. Nothing in the URL can switch
  on a feature the deployment config switched off, ask for more interface than the deployment's `ui` preset
  draws, or name a trusted origin. `?source=` is honoured only where the deployment config does not set
  `source`. A feature that is off is off for every caller, a host page and an assistant's tools included.
- **Fewer sites.** `"sites": { "WH-04": { "enabled": false } }` removes a site from the deployment: its
  block becomes ordinary city and nothing lists, counts, draws or accepts it. The remaining sites keep their
  ids, and so do their docks, forklifts and pallets.
- **More sites.** An entry with a `building` lays out a site of the deployment's own
  ([docs/INTEGRATION.md](docs/INTEGRATION.md#sites)).
- **Another business.** `"domain": "model", "model": "./plant.json"` shows a model file.
- **More fields.** `quality` pins or frees the rendering tier ([docs/PERFORMANCE.md](docs/PERFORMANCE.md));
  `catalog`, `languages`, `messages` and `alerts` add carriers, products, languages, wording and alert
  thresholds ([docs/EXTENDING.md](docs/EXTENDING.md)).

The details are in [docs/INTEGRATION.md](docs/INTEGRATION.md#configuration).

## Embed it

The view runs in an iframe. The SDK makes the frame and turns `postMessage` into promises and events. It is
one dependency-free ES module, built to `dist/sdk/lindworm-embed.js` with its type declarations beside it,
so a deployment of the view also serves it at `/sdk/lindworm-embed.js`.

```html
<div id="yard" style="height: 480px"></div>

<script type="module">
  import { embed } from 'https://yard.example.com/sdk/lindworm-embed.js'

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
<lindworm-view src="https://yard.example.com/" ui="compact" site="WH-03" style="height: 480px"></lindworm-view>
```

In the page that runs the view itself, the same API is `window.Lindworm`.

Things to know:

- A host page on another origin is answered only if its origin is trusted: listed in `embedOrigins` in the
  deployment config, or in `VITE_EMBED_ORIGINS` at build time. Otherwise `ready` rejects after its timeout.
- Type declarations are built with the SDK: `dist/sdk/lindworm-embed.d.ts` and the `dist/sdk/types/`
  folder it refers to. Keep them together when copying the SDK elsewhere.
- The reference server sends CORS headers for `/sdk/`, so a page on another origin can import the module
  from it. Behind another web server, add the header for that path or copy `lindworm-embed.js` into the host
  application.

`embed-demo.html` is a stand-in host application that uses the SDK: it embeds the view with `ui: 'compact'`,
switches sites, steps inside, changes theme and language, and lists trucks and alerts from `getState()`. It is
served at `/embed-demo.html`. Every option, method and event, the `<lindworm-view>` attributes and the
underlying `postMessage` protocol are in [docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding).

## Use it from an assistant

No assistant ships with Lindworm. Two things make adding one a small job.

**Tools in the view.** `tools()` returns the host API as tool definitions (a name, a description, a JSON
Schema, and an `effect` of `read`, `view` or `operation`), and `callTool(name, input)` runs one and answers in
a form that can go straight back to a model. For the warehouse there are sixteen: `get_state`, `find`, `select`,
`clear_selection`, `go_to_site`, `show_network`, `enter_building`, `exit_building`, `show_past`, `back_to_now`,
`busiest_spots`, `what_if`, and the four operations
`set_dock_closed`, `set_truck_held`, `depart_truck_now` and `set_forklift_resting`. A host should ask a person
before running a tool whose effect is `operation`. A read-only view leaves the operations out of the list,
and a deployment can add tools of its own.

**An MCP server without a view.** `server/mcp.ts` offers the yard to any MCP client over stdio. It talks to
the backend contract, not to a browser.

```bash
npm run api          # a backend to talk to, in one terminal
npm run build:mcp    # writes dist-mcp/mcp.js
claude mcp add lindworm -- node /absolute/path/to/dist-mcp/mcp.js
```

Its tools are `get_yard_overview`, `list_trucks`, `find_free_docks` and the same four operations;
`--read-only` leaves the operations out, and `--api` points it at another backend. Pointed at a model's gateway
(`--api http://localhost:8787/api/v2/factory`) it offers `get_overview`, `list_things` and `operate` instead, and `show_map`, a live map
in the conversation, to a client that supports MCP Apps.

A sketch of an assistant loop, the tool tables and the MCP details are in
[docs/INTEGRATION.md](docs/INTEGRATION.md#tools-for-an-assistant).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 (set `PORT` to change it), with the reference API at `/api/v1` |
| `npm run build` | Type-check, build the app and the demo host page into `dist/`, then build the SDK |
| `npm run build:sdk` | Build the embedding SDK into `dist/sdk/lindworm-embed.js`, and its type declarations into `dist/sdk/lindworm-embed.d.ts` and `dist/sdk/types/` |
| `npm run build:api` | Bundle the standalone reference server into `dist-api/` |
| `npm run build:mcp` | Bundle the MCP server into `dist-mcp/mcp.js` |
| `npm run build:core` | Bundle the twin core and the gateway into `dist-core/lindworm-core.js`, with type declarations, for a program of your own |
| `npm run api` | Build and run the reference API alone on port 8787 |
| `npm run serve` | Build the app and the API and serve both from port 8787 |
| `npm run plan -- <file>` | Turn a map (GeoJSON) or a drawing (DXF) into a piece of a model file; see [MODELS.md](docs/MODELS.md#from-a-map-or-a-drawing) |
| `npm run mcp` | Build and run the MCP server on stdio, for trying it by hand |
| `npm run typecheck` | `tsc -b` over the app, the SDK, the servers and the config files |
| `npm run lint` | oxlint |
| `npm test` | Vitest, once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run check` | Type-check, lint, test, build and the size of the download, in that order |
| `npm run preview` | Serve the built app with Vite's preview server (no API) |

The standalone server takes `--port` (or `PORT`, default 8787), `--host` (or `LINDWORM_HOST`, default
`127.0.0.1`, so only this machine can reach it; `0.0.0.0` lets other machines in), `--allowed-hosts` (or
`ALLOWED_HOSTS`, names it answers to besides `localhost` and IP addresses, such as its public name behind a
proxy),
`--static` (or `STATIC_DIR`), `--twin` (or `LINDWORM_TWINS`: a model, a model file or a gateway's settings),
`--data` (or `LINDWORM_DATA`: where a gateway keeps its reports), `--plugin` (or `LINDWORM_PLUGINS`: modules that add
kinds of sources),
`--frame-ancestors` (or `FRAME_ANCESTORS`, a CSP source list naming who may frame the app; not sent by
default) and `CORS_ORIGIN` (default `*`: pages anywhere may read the API; or a list of origins, which may
also send commands). Commands from a page on another origin are refused unless that origin is listed. The
MCP server takes `--api` (or `LINDWORM_API`, default `http://localhost:8787/api/v1`) and `--read-only` (or
`LINDWORM_READ_ONLY=1`).

## Project layout

```
src/
  twin/           the core of a modelled twin, in plain TypeScript with nothing of the view in it: the formula language,
                  the model file and its checks, state, reports and commands, mapping of foreign JSON, recording,
                  rules, trends, what-if
  domain/         the interface between the shell and a business (`Domain`), and which one is active
  domains/
    warehouse/    the warehouse, written in code: its sites and layouts (data/), world and simulation (sim/), contract
                  (protocol/), reference backend (backend/), scene and halls (scene/), cards and lists (panels/)
    model/        any business described by a model file: scene, cards and lists drawn from the file; the built-in
                  models are in models/
  app/            configuration (config.ts), extension points (extensions.ts), layout rules, the view-in-URL codec
  components/ui/  the shell's panels: top bar and search, KPI cards, detail panel, operations panel, notifications, camera
                  controls, minimap, replay bar, what-if card, phone sheet, and what stands in for a failed scene
  embed/          the host API: its types (api.ts), its implementation over window.Lindworm and postMessage
                  (bridge.ts), and its tools (tools.ts, toolSpec.ts)
  hooks/          tour mode, interface scaling, layout
  i18n/           t() and the Chinese dictionary
  scene/          the shell's 3D: canvas and frame loop, camera, building kit, materials, name plates, rendering tiers
  store/          interface state and replay
sdk/              the embedding SDK: embed(), LindwormClient, the <lindworm-view> element
server/           the reference API, the gateway of modelled twins (twin.ts, twins.ts, journal.ts) and its sources
                  (sources.ts), both as one module for any runtime (portable.ts), the standalone server, and the MCP
                  server (mcp*.ts)
public/           files served as they are: icons, the example deployment config, the JSON Schemas of config and model
embed-demo.html   a stand-in host page that embeds the view through the SDK
e2e/              the checks in real browsers
examples/         twins to start from, with all it takes to run them: a home with Wyvern sensor nodes, a hall where people and forklifts are followed
docs/             the documents below, the OpenAPI description, screenshots
```

| Document | What it covers |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit together |
| [docs/MODELS.md](docs/MODELS.md) | Describing another business in a file, and connecting it to real systems |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | The backend contract, configuration, embedding, tools, the MCP server |
| [docs/EXTENDING.md](docs/EXTENDING.md) | What a deployment can add without changing the source, and what it cannot |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | What a frame costs, the rendering tiers, what was measured and how to measure |
| [docs/CITIES.md](docs/CITIES.md) | What it does for a town or a city, and what a municipality still misses |
| [docs/HANDOVER.md](docs/HANDOVER.md) | Where the project stands, what is not proved, what to do next and why |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Known defects, open questions and ideas not done yet |
| [docs/openapi.yaml](docs/openapi.yaml) | The reference API as OpenAPI 3.1 |

## Status

Version 0.1.10; see [CHANGELOG.md](CHANGELOG.md). The view works end to end in demo mode and against the
reference backend. What it is not, yet:

- Nothing in it is real. The warehouse, the factory, the microgrid, the hospital, the city and the home are invented, and no real plant, warehouse or
  system has been connected yet. The gateway has been tested against stand-ins only. The nearest to a real device is
  [examples/wyvern](examples/wyvern): the firmware of a [Wyvern](https://github.com/Kukutx/Wyvern) sensor node, run on a computer
  with invented readings, behind a real MQTT broker. [examples/tracking](examples/tracking) has been run with the published output of a
  camera tracking system, which films a simulated warehouse.
- The reference backend is a simulation without persistence. Neither it nor the gateway authenticates anyone.
- A what-if runs the demo's own rules forward. Its figures are not calibrated against a real operation.
- A warehouse site is one of four kinds of building on one block of an invented city, not a real floor plan. Pallets in
  the yard and sea containers are seeded locally, not reported by a backend.
- Indoors, which truck a forklift serves and whether it is charging come from the live world. The path it
  drives between that truck's door and the racking is played out by the view and is illustrative.
- In the warehouse's live mode, the dock timeline and what can be replayed start when the view connects. The demo
  back-fills a plausible morning.
- There is no authentication and there are no roles. The user shown in the top bar is a label from
  the configuration, and read-only mode is a setting of the view, not a permission.
- The phone layout has been checked in a desktop browser's phone and tablet emulation (312 to 1023 px
  wide, upright and on its side), not yet on a real phone or tablet; the browser's own bars and the
  on-screen keyboard are untested there.
- There is exactly one world per page, so one view per iframe. Two views on one host page are two iframes.
- The MCP server is covered by unit tests and has been driven over stdio against the reference backend. It
  has not yet been used in a conversation in Claude Desktop, Claude Code or Codex.
- Frame time has been measured on one machine with integrated graphics, once, before the building meshes
  were merged and the rendering tiers were added; it has not been re-measured since, and nothing has been
  measured on other hardware. The figures and how to measure on your own machine (`?stats`, `__wt.bench()`)
  are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
- At WH-01's default camera angle the lamps over its front doors sit just under the eave of its pitched roof
  and show only a sliver (the other four sites' lamps are in full view); the bay labels carry the same
  status. Beside the door a lamp would be hidden by the next bay's trailer, so they stay where they are until
  a place that stays clear is found.
- The browser console shows a deprecation warning for `THREE.Clock` on every load. It comes from
  @react-three/fiber, which still uses it in 9.8.2, not from this code.

Known defects, open questions and ideas not done yet are in [docs/ROADMAP.md](docs/ROADMAP.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md); security notes
are in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Kukutx.

The maps in `public/towns/` and the places in the Bologna model come from OpenStreetMap and are under the
[ODbL](public/towns/README.md).
