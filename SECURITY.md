# Security

## What this project is

Lindworm is a browser front end, a server, an embedding SDK and an MCP server. The server (`server/`) is two things
in one process. The *reference backend* for the warehouse (`src/domains/warehouse/backend/mockBackend.ts`) exists so the
view can be developed and demonstrated against a real HTTP API; it runs a simulation and holds no real data. The
*gateway* (`server/twin.ts`), which runs only when it is given a model with `--twin`, takes reports from real systems
and holds what they said.

None of these parts authenticates anyone. Access control belongs to the backend that holds the real data and
to the product that embeds the view. The sections below say what each part does and does not protect.

## The reference backend

- It has no authentication and no authorisation. Any program that can reach it can read the state and send
  commands.
- The standalone server listens on `127.0.0.1` by default, so only programs on the same machine can reach it.
  `--host 0.0.0.0` (or `LINDWORM_HOST`) opens it to the network; the Docker image does this inside the
  container, so publish it with `-p 127.0.0.1:8787:8787` to keep it on the host.
- It answers only requests for this machine's own names (`localhost`, `*.localhost`), for an IP address, and
  for the names in `ALLOWED_HOSTS`; any other name gets `403`. This holds wherever it listens, so also in
  the Docker image published on `127.0.0.1` alone. A page on a site that points its own name at the server's
  address ("DNS rebinding") is the server's own origin as far as the browser can tell, so the origin checks
  below would let it through; its name does not, and it cannot use an IP address instead. Behind a proxy,
  every name in `X-Forwarded-Host` is checked as well, so a proxy that rewrites `Host` must send it
  (`proxy_set_header X-Forwarded-Host $host;`); without it a rebound page can read the state through the
  proxy, though not send commands. The `403` page names the host it refused, so the operator sees what to
  allow; behind a proxy whose own upstream name is not allowed, every visitor sees that internal name until
  it is.
- A web page on another site cannot make the viewer's browser send it commands. Both `POST` routes refuse a
  request whose `Sec-Fetch-Site` header (or, from an older browser, `Origin` header) says it comes from a page
  on another origin, with `403` and `forbidden`, unless that origin is listed in `CORS_ORIGIN`. A command must
  also be sent as `application/json` (anything else, or no type, gets `415`), which a page on another origin
  cannot do without the browser asking the server first. Behind a proxy that rewrites `Host`, the `Origin`
  comparison uses `X-Forwarded-Host`, which a page on another site cannot set. Programs that are not browsers send neither header and are
  not affected; this protects the people browsing, not the port.
- Pages on any origin may read the state by default (`Access-Control-Allow-Origin: *`). `CORS_ORIGIN` set to
  a list of origins narrows that to the list. `*` lets pages read; it never lets them send commands.
- It exposes `POST /api/v1/debug/drop`, which closes every open stream. It is there to exercise reconnection
  and is not part of the contract. It is guarded like a command.
- It keeps everything in memory and applies no rate limiting. The only request limit is a 16 KiB cap on a
  command body, counted in bytes: past it the server stops reading, answers `413` and closes the connection.
- A static file that cannot be read (locked, or deleted while the server runs) gets an error answer; it does
  not stop the server.
- An error inside the server is logged where the server runs; the caller gets `500` with `internal error`
  and no details.

What it does take care of, when the standalone server also serves the built app (`--static`):

- The mapping from a request path to a file (`resolveStatic` in `server/static.ts`) never returns a path
  outside the served folder. Traversal and encoded-traversal paths fall back to `index.html`.
- Every static file is sent with `X-Content-Type-Options: nosniff`, and every page with
  `Referrer-Policy: no-referrer` (`securityHeaders` in the same file).
- Started with `--frame-ancestors "<CSP source list>"`, or with `FRAME_ANCESTORS` set, it sends
  `Content-Security-Policy: frame-ancestors ...` on pages, so the browser refuses to show the app in a frame
  on any other site. A list that contains anything that is not a valid source is not passed on: the server
  sends `frame-ancestors 'none'` instead and says so at start-up, so a mistake in the list closes the door
  and does not open it. Without the option no such header is sent and anyone may frame the app.

`server/static.test.ts` covers all three. These headers are on static files only, not on the API's
responses. The SDK under `/sdk/` is also sent with `Access-Control-Allow-Origin: *`, so that pages on other
origins can import it; that is decided on the file being served, so a path such as `/sdk/../x` that leads
outside the folder does not get it. `server/http.test.ts` covers this and the points above.

Do not deploy the reference backend as it is on a network you do not control. A production backend
implements the same routes (see [docs/INTEGRATION.md](docs/INTEGRATION.md)) over its own records and adds
authentication, authorisation and transport security.

## The gateway for model twins

Everything above about hosts, origins and commands holds for the gateway's addresses under `/api/v2/{model}` too. As it
may hold real data, note also:

- **Reading and commanding need no sign-in.** Whoever can reach the server can read a twin's state and record and send it
  commands. Put a proxy that signs people in before it, and keep `--host` at its default unless there is one.
- **Who may give which command** is said by `people` in the gateway's settings
  ([MODELS.md](docs/MODELS.md#who-may-give-which-command)), by the name the proxy gives in a header. The header is believed from this
  machine only, or, once `LINDWORM_PROXY_TOKEN` is set, only with that token in `X-Lindworm-Proxy`; any program on this machine can
  therefore name whom it likes while there is no token, and so can whoever a port forward or a container network on it lets in. Set one, too, where the gateway's port can be reached past the proxy. The
  proxy must overwrite the headers on every request: one that only adds to them, or never sets the one for groups, lets a visitor
  choose their own. Settings with a slip in them, or an empty token, stop the server at its start. While `people` is set, reports are taken only with
  `LINDWORM_INGEST_TOKEN`, since who may say what a thing is could say what may be done with it. The log names who gave each command, and so holds
  personal data.
- **Reports** (`POST /telemetry`) are taken only from this machine, unless `LINDWORM_INGEST_TOKEN` is set; then every
  report has to carry it as `Authorization: Bearer …`, from this machine as well. Behind a proxy on the same machine
  every request comes from this machine, so set the token there. A page on another origin is refused whatever it sends.
  A body may be 2 MiB. What is wrong in a report is refused and said, and the rest is taken.
- **Keys of the systems it asks** are written in the settings file as `$NAME` and read from the environment, so that
  the file holds none. Whoever can write the settings file decides which addresses the gateway calls, and with which of
  the environment's values: protect it as you would protect code. A redirect is not followed, so a key goes only to the
  address it was written for.
- **Sources** of the kinds `websocket`, `mqtt` and `homeassistant` send their credentials as the settings say: use `wss:` and `mqtts:` on any
  network that is not your own. The certificate is checked, and there is no setting to leave that out. Whoever may publish to
  the topics a gateway listens to can tell it anything about the things mapped there: that is for the broker's rights to settle. With `homeassistant`
  the same goes for the topics commands are written to: a device's own description names them. Topics with a wildcard in them are
  refused, and of the templates in a description only paths and a fixed list of filters are read: none is run.
- **Plugins** (`--plugin`, `LINDWORM_PLUGINS`) are code and run with everything the server may do. Name only files
  you would run by hand.
- **Commands** are posted to `commands.url` when there is one, with its headers, or published through the connector in
  `commands.via`, and are refused with `forbidden`
  when nothing is there to carry them out. The gateway checks that the model has the command, that it may be given now
  and that its arguments are in range, and whether this person may give it where `people` says so. A system asked at
  `commands.url` is told who gave it (`by`); one reached through a connector is not, and there only the gateway's log says so. The receiving
  system has the last word.
- **Files.** With `--data`, reports are written as they came to one file a day, unencrypted, and are never deleted by the
  gateway. How long to keep them is up to whoever runs it.
- **Feeds.** A model's `feeds` have each viewer's browser ask the addresses named there, which thereby learn the viewer's IP address, as with any
  picture from elsewhere. They are asked with no cookie, no key and no referrer, over `https` only. A model that may not cause that has none, or is served by a gateway.
- **A model file is data.** Its formulas are read by a parser of their own (`src/twin/expression.ts`) that knows a
  fixed list of functions and never runs JavaScript. A model's texts are shown as text. The glTF files it names are fetched by
  the viewer's browser from the address given, may not fetch anything themselves, and are refused past 100,000 triangles.

## Configuration and the URL

Settings come from the build, from the deployment's `lindworm.config.json` and from the URL
(`src/app/config.ts`). The URL is under the control of whoever opens or frames the page, so it is the least
trusted of the three.

- A URL can switch features off (`?features=-actions`). It cannot switch on a feature that the `features`
  map of the deployment config switched off, and names without a leading minus are ignored.
- A URL cannot name a trusted origin, and cannot change the API base, the brand, the user or the site names.
- A URL can ask for less interface than the deployment draws (`?ui=compact`, `?ui=none`), never for more:
  `?ui=full` does nothing to a deployment configured with `"ui": "compact"`.
- A URL can choose the data source (`?source=demo` or `?source=live`) only where the deployment config does
  not set `source`. A deployment that must never show demo data should set `"source": "live"`.
- A feature that is off is off for every caller: the buttons, the keyboard, the URL, a host page and an
  assistant's tools all go through the same check. The same holds for a site the deployment has switched
  off: nothing lists it or accepts it.
- A URL can choose among the domains and models of the build (`?domain=`, `?model=`) only where the deployment config
  does not. It cannot name an address to load a model from.
- A URL can choose the rendering quality (`?quality=`), including a higher tier than the deployment config
  asks for. That costs only the viewer's own machine.
- `lindworm.config.json` can list trusted origins and so decides who may drive the view. Protect write
  access to it as you would protect the application's code. The same goes for anything that can set
  `window.LINDWORM_CONFIG` before the app loads.

## Read-only mode is not access control

With the `actions` feature off, the view hides its action buttons and answers every command with
`{ ok: false, reason: 'forbidden' }` without sending it, whether the command came from a button, the host
API, a tool call or `postMessage`.

This is a convenience of the view. It stops this view from sending commands. It does not stop anyone who can
reach the backend from calling `POST /api/v1/commands` directly, and when it was set through the URL it can
be undone by whoever controls the URL. A backend that must not accept commands from some callers has to
enforce that itself; the contract gives it `403` with `forbidden` to say so, and the view shows that as a
refusal.

The signed-in user shown in the top bar is a label taken from the configuration. Nothing checks it.

## The embed bridge and the SDK

- The client sends no credentials or tokens to the backend and has no notion of users or roles.
- The embed bridge (`src/embed/bridge.ts`) answers `postMessage` calls only when they come from the window
  that directly frames the view, and only when that window's origin is the view's own origin or a trusted
  one. Trusted origins are listed in `VITE_EMBED_ORIGINS` at build time or in `embedOrigins` in the
  deployment config. Messages from any other origin are ignored without a reply. Origins are compared whole.
- The list is deliberately not a URL parameter: a URL parameter would let any page that frames the view
  declare itself trusted.
- A trusted host can send operator commands through the bridge, directly or as tool calls, unless the view
  is read-only. Treat the list of trusted origins as a list of parties allowed to operate what the view shows.
- The SDK client (`sdk/index.ts`) sends only to the origin of the frame it was given and accepts messages
  only from that frame and that origin.
- The bridge does not stop other sites from displaying the view in a frame. If that matters, serve the pages
  with a `Content-Security-Policy: frame-ancestors` header that names the allowed hosts. The reference server
  sends one when started with `--frame-ancestors` or `FRAME_ANCESTORS` (see above); behind another web
  server, set it there. The list of frame ancestors and the list of trusted origins are separate settings.
- Development builds expose the world and the store on `window.__wt` for debugging. Production builds do not.

## Tools and assistants

`tools()` and `callTool()` let a language model drive the view. Each tool declares an `effect`: `read`,
`view` or `operation`. Operation tools send operator commands. The view does not ask anyone for confirmation
and does not know who is asking; a host that connects a model should ask a person before running a tool
whose effect is `operation`, and should treat the model's tool input as untrusted. `callTool` checks input
against the tool's schema and never executes anything other than the built-in tools and the tools the
deployment itself added.

A read-only view leaves operation tools out of `tools()`, and refuses the built-in ones if they are called
all the same. A tool that a deployment added is run when called by name whatever its declared effect, so its
handler must make any change through `command()`, which a read-only view refuses.

## The config file and extension scripts are trusted

`lindworm.config.json` and the scripts on `window.LINDWORM_EXTENSIONS` are the deployment's own data and
code (see [docs/EXTENDING.md](docs/EXTENDING.md)). The view treats them as such:

- An extension script runs in the page with the same privileges as the app. It can read the whole world,
  register tools that an assistant will call, and do anything else a script on that origin can do. There is
  no sandbox and no permission model for extensions.
- The config file can name trusted origins, switch read-only mode off, and change what the interface says.
  Text from it is shown as text, not as markup.
- The checks the view applies to both are for mistakes, not for hostile input: a carrier without a usable
  colour is left out, an extension that throws is skipped.

Protect write access to the config file, to `index.html` and to any extension script as you would protect
the application's own code. Do not build either from input you do not control.

## The MCP server

`server/mcp.ts` is a local process that an MCP client starts and talks to over stdio.

- It has no authentication of its own. Whoever can start it, or write to its stdin, can use every tool it
  offers.
- It sends no credentials to the backend. It can reach whatever the machine it runs on can reach at the URL
  given by `--api` or `LINDWORM_API`.
- `LINDWORM_API_TOKEN` is sent with each request as `Authorization: Bearer …`, for a proxy that signs programs in. It is read from the
  environment only, and goes to the address in `--api` and no other. Use `https` there on any network that is not your own.
- With the default tools it can send operator commands: the warehouse's four, or those of a gateway's model that the caller may give. `--read-only` (or `LINDWORM_READ_ONLY=1`)
  removes them from this server; like the view's read-only mode, that is not access control on the backend.
- The map it shows in a conversation (`server/mapView/`) is a page that declares no outside address, so the client's sandbox keeps it from
  loading or sending anything. Names and readings are drawn as text, never as markup, and it sends no commands.
- Run it locally, on the machine of the person using the assistant, against a backend that person is allowed
  to use, or behind the backend's own authentication. Do not expose it as a network service.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Open a private security advisory on the repository
instead (the "Security" tab, then "Report a vulnerability"). Include what you found, how to reproduce it and
which version or commit you tested. If private advisories are not enabled on the repository, open an issue
that says only that you have a security report to share, without the details.
