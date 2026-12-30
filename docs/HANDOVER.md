# Handover

For whoever takes this project over, a person or an agent, with nothing but the repository. It says where things stand, what
has not been proved, what to do next and why in that order. Details stay where they are kept: how the code fits together in
[ARCHITECTURE.md](ARCHITECTURE.md), single defects and ideas in [ROADMAP.md](ROADMAP.md). Correct this page in the change that
makes a line of it untrue.

## What it is for

A digital twin platform that is not tied to one business: any place drawn from a model file, fed by a gateway. The warehouse is one
domain among others. It is a personal trial project, and no company's code or data belongs in it.

A change is good when it makes the next business easier to describe, and keeps the core free of any business. The test for that:
write a model of something unlike the ones there are, and change the core where the model cannot say what it needs.

## Where it stands

- **Live demo:** https://kukutx.github.io/Lindworm/, published from `main` by `demo.yml`. Seven examples: the warehouse at the
  address itself, and `?domain=` with `bologna`, `city`, `factory`, `microgrid`, `hospital` or `home`. `&lang=` takes `en`, `zh` or `it`.
- **Real data:** only Bologna. Its buildings and places come from open maps and the city's survey, and three car parks are read live
  from the city's open data ([CITIES.md](CITIES.md)). Everything else is invented and says so on screen. No internal system of any
  company or municipality is connected. Do not present it as more than this.
- **Release:** none has been tagged. `package.json` says 0.1.9; everything since is under "Unreleased" in the changelog.
- **Checks:** types, lint, unit tests, the build, a Docker image that is built, started and probed, security scans, and the built app in
  Chromium, Firefox and WebKit on a desktop and an emulated phone.

## Not proved yet

Nothing below is known to be broken. It has not been tried, so do not claim that it works.

| What | How to settle it |
|---|---|
| Real phones: speed, touch, the browser's bars | Open the demo on an iPhone and a mid-range Android with `?stats`; walk through Bologna, the sun study and a hall |
| A physical Wyvern board, its flashing page, its hotspot on a phone | Follow [examples/wyvern](../examples/wyvern): the node should appear in the room its name says, and `identify` should blink its LED |
| Devices of other makers that describe themselves over MQTT | Add one to the same broker and compare what appears with what it announces |
| The map in a conversation (`show_map`) in Claude Desktop, claude.ai or Codex | Connect the MCP server and ask for the map. It was checked with the official client library and the host side of `@modelcontextprotocol/ext-apps`, not in a real chat |
| Any real system behind the gateway | The first real installation. Start with reading only |
| What-if figures and the mould estimate | They follow formulas nobody has fitted to records: they show a direction, not an amount |
| Weak graphics hardware | [Measure on the machine](PERFORMANCE.md#measuring-on-your-own-machine). Frame rates from a cloud container say nothing |

## What to do next

In this order. The first three cost little and may change what comes after them.

1. **Settle the table above, phones first.** The demo is shown to people, and a phone is where they open it. Needs somebody with
   the device.
2. **Tag a release, 0.2.0.** The changelog's "Unreleased" part holds the change from a warehouse view to a platform. Without a tag nobody who
   deploys it can say which version they have or go back to one.
3. **Guard quality by machine.** Two checks are missing. One measures every status label against its box, in each example and
   language: Italian labels overran theirs until somebody looked. The other holds the size of the bundle and the time of a simulation
   step to a limit: both were measured by hand and nothing stops them from growing.
4. **Connect one real source for some weeks** (a Wyvern node is the cheapest). Fitting the formulas, learning what is normal and
   showing how sure a forecast is all need such a record, and are guesswork before it.
5. **Say who may do what.** The gateway takes commands and leaves people to a proxy. Reading an identity the proxy has checked, and a
   rule per command in the gateway's settings, would do for a first real operator. Do not build a sign-in of its own.
6. **Places larger than one disc.** Tiles that come and go with the view, then CityJSON or 3D Tiles, then terrain, in that order: tiles
   help every town, the formats only those that have such a model. Shadows need the ground's slope once there is terrain.
7. **Let a deployment add a panel** without changing the source, as it can add tools, rules and languages today
   ([what cannot be extended yet](EXTENDING.md#what-cannot-be-extended-without-changing-the-source-yet)).
8. **Divide the largest files** when a change touches them anyway: `src/scene/camera.ts`, `src/twin/model.ts` and
   `src/store/useStore.ts` have 900 to 1,100 lines each. Not as a project of its own: they are tested, and moving them helps no reader of the view.
9. **WebGPU**, once React Three Fiber 10 and drei are out of beta. The scene has no shader code of its own.
10. **More protocols** (OPC UA, Modbus, Sparkplug B) when somebody has such a machine. Each is a source kind in a plugin, so none blocks anything.

## Settled, and why

Open one of these again only with a new fact.

- **Its own repository, apart from [Wyvern](https://github.com/Kukutx/Wyvern).** That one holds firmware with rules made for hardware. The two share a
  protocol, Home Assistant's MQTT discovery, and no code, so either can be replaced.
- **A new business is a model file**, not code. A new protocol is a plugin.
- **The core draws nothing and the gateway is written against standard `Request` and `Response`,** so both run in Node, Deno, Bun or a worker.
- **WebGL, server-sent events, no WebAssembly:** the reasons are in [PERFORMANCE.md](PERFORMANCE.md#what-was-looked-at-and-left).
- **Gaussian splats: not now.** In three.js they need WebGPU, and there is no scan of a real place to show.
- **No aliases for the old name, WareTrack.** Only recordings saved under it still open.
- **CodeQL's report on `commands.url` in `server/twin.ts`** is by design: the operator's own settings name the address ([SECURITY.md](../SECURITY.md)).

## Wyvern

- A node's firmware describes itself, and the source kind `homeassistant` (`server/discovery.ts`) finds it with no settings per node.
  [examples/wyvern](../examples/wyvern) holds the home model, the gateway's settings, a broker and a guide.
- Without a board: `projects/env-node/firmware/host/virtual_node.py` in Wyvern compiles the real firmware for the computer and talks to a
  real broker; its readings are made up. `server/fixtures/wyvern-env-node.json` here holds messages that firmware sent.
- Not joined: the smart car. It needs a fixed id in a mapping and a translation of commands.
- Open in Wyvern: [pull request 7](https://github.com/Kukutx/Wyvern/pull/7), a draft that puts the over-the-air update code in one place. It conflicts
  with `master`; merge `master` into it first. Lindworm does not depend on it.

## Working on it

- Rules for agents are in [AGENTS.md](../AGENTS.md), past errors in [MISTAKES.md](../MISTAKES.md), conventions and recipes in
  [CONTRIBUTING.md](../CONTRIBUTING.md). Every new text needs English, Chinese and Italian.
- A review bot comments within about ten minutes of a pull request being opened. Read its comments before merging: green checks do not show them.
- In a cloud container, `npm install` drops the `libc` fields of `package-lock.json`; put them back. Browser tests need Playwright's own Docker
  image; Firefox gets WebGL only in a headed run under Xvfb, and `CHECK_GL=system` makes Chromium draw several times faster there.
- Chrome crashes on a sandboxed `srcdoc` frame in a page at `about:blank`, and applies an emulated phone's pixel ratio to it twice;
  `e2e/conversation.spec.ts` works round both.
- On Ubuntu 26.04 Mosquitto may read its settings only from `/etc/mosquitto`; the tests start it with `-p` and no file.
- To show unreleased work to somebody, build one HTML file with everything in it: it opens from disk by double click, live figures included.
