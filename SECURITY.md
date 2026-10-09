# Security

## What this project is

WareTrack is a browser front end plus a *reference* backend. The reference backend (`server/`, backed by
`src/backend/mockBackend.ts`) exists so the view can be developed and demonstrated against a real HTTP API. It
runs a simulation and holds no real data.

## What the reference backend does not do

- It has no authentication and no authorisation. Anyone who can reach it can read the state and send
  commands.
- The standalone server answers cross-origin requests from any origin by default
  (`Access-Control-Allow-Origin: *`; set `CORS_ORIGIN` to narrow it).
- It exposes `POST /api/v1/debug/drop`, which closes every open stream. It is there to exercise reconnection
  and is not part of the contract.
- It keeps everything in memory and applies no rate limiting. The only request limit is a 16 KiB cap on a
  command body.

One thing it does take care of: when the standalone server also serves the built app (`--static`), the
mapping from a request path to a file (`resolveStatic` in `server/static.ts`) never returns a path outside
the served folder. Traversal and encoded-traversal paths fall back to `index.html`, and
`server/static.test.ts` covers this.

Do not deploy the reference backend as it is on a network you do not control. A production backend
implements the same routes (see [docs/INTEGRATION.md](docs/INTEGRATION.md)) over its own records and adds
authentication, authorisation and transport security.

## The front end

- The client sends no credentials or tokens to the backend and has no notion of users or roles. The name in
  the top bar is a placeholder.
- The embed bridge (`src/embed/bridge.ts`) answers `postMessage` calls only when they come from the window
  that directly frames the view, and only when that window's origin is the view's own origin or one listed in
  `VITE_EMBED_ORIGINS` when the view was built. Messages from any other origin are ignored without a reply.
  The list is fixed at build time on purpose: a URL parameter would let any page that frames the view declare
  itself trusted.
- A trusted host can send operator commands through the bridge. Treat the list of embed origins as a list of
  parties allowed to operate the yard.
- The bridge does not stop other sites from displaying the view in a frame. If that matters, serve the built
  app with a `Content-Security-Policy: frame-ancestors` header that names the allowed hosts. The reference
  server does not set one.
- Development builds expose the world and the store on `window.__wt` for debugging. Production builds do not.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Open a private security advisory on the repository
instead (the "Security" tab, then "Report a vulnerability"). Include what you found, how to reproduce it and
which version or commit you tested. If private advisories are not enabled on the repository, open an issue
that says only that you have a security report to share, without the details.
