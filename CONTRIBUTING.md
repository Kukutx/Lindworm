# Contributing

Thanks for taking an interest in Lindworm. This file covers how to set the project up, the conventions the
code already follows, and step-by-step recipes for the most common kinds of change. How the code is
organised is described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Setup

You need Node.js 22.12 or newer (CI runs on Node 22) and npm.

```bash
npm install
npm run dev        # http://localhost:5173/  and  http://localhost:5173/?source=live
```

Before you open a pull request:

```bash
npm run check      # type-check, lint, test, build (the app, the demo host page and the SDK), and the size of the download
npm run build:api  # if you touched server/, src/twin/ or src/domains/warehouse/backend/
npm run build:mcp  # if you touched server/mcp*.ts or src/domains/warehouse/protocol/
npm run check:browsers  # if you changed what the interface shows or how it is used (see below)
```

The CI workflow runs `typecheck`, `lint`, `test`, `build`, `build:api`, `build:mcp` and `build:core`, and builds and
starts the Docker image. A pull request that touches the app is also checked in the three browsers (`browsers.yml`).

### The check in real browsers

The unit tests run in Node, without a page. What only a browser shows is checked by `npm run check:browsers`:
the 3D view drawing, the panels and the phone sheet, picking through the interface, the language and theme
switches, keyboard focus where it has broken before, and accessibility. Install its browsers once:

```bash
npx playwright install firefox webkit   # and chromium without Google Chrome; on Linux add --with-deps
npm run check:browsers
```

It builds the app into `dist-browsers/`, serves it on port 4179 (set `CHECK_PORT` for another) and stops the
server when the run ends, failed or not. The tests in `e2e/` run in Chromium (your Google Chrome, if it is
installed), Firefox and WebKit, each at 1440 x 900 and as a 390 x 844 touch phone, one browser at a time, so the
computer stays usable: the runner and the server run below normal priority, and the browsers start so (on Windows,
Chrome and Firefox may set their page processes back to normal). It takes three to six minutes on an 8-core Windows
PC, more while the computer is busy, and ends with a line per browser and screen. It uses the default settings: your own
`public/lindworm.config.json`, `.env` files and `VITE_*` variables are left out.

- A test fails on an uncaught error, a console error or warning, a failed request, or a WebGL context lost by a
  canvas in the page. Messages that are known and harmless are listed, each with its reason and the engines that
  show it, in `ALLOWED_MESSAGES` in `e2e/fixtures.ts`.
- The accessibility test runs axe-core with the WCAG 2.0 to 2.2 A and AA rules on the main states and fails on
  any finding. `ALLOWED` in `e2e/axe.ts` lists the findings that are not defects, each with its reason;
  never add a real defect there to make the check pass.
- `e2e/words.spec.ts` opens every example in every language, its lists and a card of each kind, and fails on a text that runs
  past its box, is cut through at its side or lies over another. It runs in Chromium: `npm run check:browsers -- words --project=chromium-*`.
- A failure leaves a screenshot, and axe's full findings, under `test-results/`.
- On a machine without a display or a GPU, Firefox has WebGL only with a window: run
  `CHECK_GL=system xvfb-run -a -s "-screen 0 1600x1000x24" npm run check:browsers -- --headed`; with `CHECK_GL=system`
  Chromium draws with Mesa too, about twice as fast as by itself. Playwright's own image
  (`mcr.microsoft.com/playwright`, in the version of `@playwright/test`) has everything it takes.
- One browser or screen: `npm run check:browsers -- --project=firefox-*` (or `chromium-phone`, …); one test:
  `npm run check:browsers -- -g "picks"`.

Things that help while developing:

| Helper | What it does |
| --- | --- |
| `window.__wt` | Dev builds only. `__wt.domain`, `__wt.cam`, `__wt.store`, `__wt.step(20)` to fast-forward 20 seconds, `__wt.frame()` to render one frame, `__wt.bench(120)` to time frames back to back |
| `?stats` | Frame rate, frame time, draw calls, triangles, the rendering tier and the time to the first frame |
| `?quality=high`, `medium`, `low` | Pin the rendering tier, so the governor does not change it under you |
| `?bg` | Dev server only. Keeps the frame loop running while the tab is in the background |
| `PORT` environment variable | Port for `npm run dev` (default 5173) |
| `npm run test:watch` | Vitest in watch mode |
| `/embed-demo.html` | A stand-in host page that embeds the view through the SDK. Its client is on `window.yard`, to try from the console |
| `public/lindworm.config.json` | A deployment config for your own dev server; copy `lindworm.config.example.json` to start |
| `node dist-mcp/mcp.js` | The MCP server on stdio, after `npm run build:mcp`. Pipe it a JSON-RPC line to try it |

## Ground rules

- **Keep the layers apart.** `src/twin/` imports nothing but itself, the shell reaches a business only through
  `src/domain/`, and a domain never imports another. `src/domain/domain.test.ts` fails otherwise. When the shell needs
  to know something new about a business, add it to the `Domain` interface and answer it in both domains; an optional
  member is for what a domain may truly not have.
- **What fits every business goes in the core or the shell; what fits one stays in its domain.** Before writing code in
  a domain, ask whether a model file could say it.
- **Keep the read/write split.** The scene and the panels only read a domain's state. In the warehouse only a
  `WorldSource` writes `world` (`src/domains/warehouse/sim/world.ts`); in a model only `Twin` writes its `TwinState`.
  A new operator action is a command, not a direct mutation from a component.
- **The backend reports what it knows, the client animates the rest.** A position is optional in both contracts. Do not
  require one, and do not report what a client works out for itself, such as speeds or routes.
- **Show only what is known.** In live mode a figure nobody has reported is "No data", never a zero, a default or the
  demo's value.
- **All state is plain JSON in and out.** `Domain.recording` captures and restores it, for the replay, for files and for
  what-if runs. State that a capture leaves out is state a replay gets wrong.
- **Procedural geometry only.** No model files and no image assets for the scene. Build shapes with `Kit`
  (`src/scene/kit.ts`) so a model is one vertex-coloured mesh, instance what repeats, and draw signage onto a
  canvas (`src/scene/materials.ts`).
- **The warehouse's reference backend stays a reference.** It exists to develop and demonstrate against. The gateway
  for model twins (`server/twin.ts`) is meant to be run, behind a proxy that signs people in: users and roles belong in
  the proxy or in the systems behind it, not in `server/`.
- **Commands leave through one door.** Every operator command, from a button, the host API or a tool, goes
  through `src/app/command.ts`, which is where read-only mode is enforced and a replay refuses. Do not call
  `runtime.command()` or `worldSource().command()` from anywhere else.
- **What a deployment shows is configuration.** A new panel or capability gets a feature switch, and the URL
  may only take features away.
- **The SDK and the MCP server have no dependencies.** `sdk/index.ts` imports types from `src/`, and nothing
  that runs except the two pure converters in `src/embed/toolSpec.ts`; the server bundles import only Node
  built-ins. Keep it that way. The host API's types live in `src/embed/api.ts`, which must stay free of
  anything that runs, because the SDK's type declarations are generated from it.
- **Extend before you fork.** If a change is a carrier, a product, a language, a threshold, an alert rule or
  a tool for one deployment, it does not belong in the source: see [docs/EXTENDING.md](docs/EXTENDING.md).
  Change the source when the extension point itself is missing.

## Code conventions

These are what the repository does today. Match the surrounding code.

### TypeScript

Strict mode is on (the default since TypeScript 6), and the `tsconfig` files add:

| Flag | What it means for you |
| --- | --- |
| `verbatimModuleSyntax` | Import types with `import type { ... }` or an inline `type` modifier |
| `erasableSyntaxOnly` | No enums, namespaces or constructor parameter properties. Use union types and plain fields |
| `noUnusedLocals`, `noUnusedParameters` | Remove what you do not use |
| `noFallthroughCasesInSwitch` | Every `case` ends in `break` or `return` |

Prefer a string-literal union and an exhaustive `switch` over a lookup that can miss; `wording.ts` relies on
the compiler to point out a missing case.

### Style

- No formatter is configured. The code uses two-space indentation, single quotes, no semicolons and trailing
  commas in multi-line literals.
- Linting is oxlint with the `react`, `typescript` and `oxc` plugins (`.oxlintrc.json`).
  `react/rules-of-hooks` is an error.
- Per-frame code avoids allocating. Reuse module-level scratch objects (`_m`, `_p`, `_q`) and write to
  three.js objects through refs inside `useFrame`, not through React state.

### Comments

- Exported functions, types and non-obvious constants carry a `/** ... */` comment that says what the thing
  is for and, where it matters, why it is the way it is. Plain sentences, no tags.
- Inline comments explain intent or a non-obvious constraint (`// a click that ends a drag is a pan, not a
  selection`). Do not restate the code.
- Longer files are divided with banner comments (`/* ---- Trucks ---- */`).
- No commented-out code.

### Wording and translation

- Every string the interface shows goes through `t()` from `src/i18n`, and has an entry in `src/i18n/zh.ts`.
  `src/i18n/i18n.test.ts` fails otherwise.
- Everything the warehouse says about its live world (statuses, summaries, feed entries, alerts, rejection messages)
  is worded in `src/domains/warehouse/sim/wording.ts`, not in components. A model's words are in its file, with their
  translations beside them.
- Business data is not translated: site names, carriers, people, bay labels and ids are shown as they come.

### Colours

Interface colours come from the theme tokens in `src/index.css` (`bg-card`, `text-ink`, `border-line`,
`text-brand`, `bg-ok-bg`, and so on). Do not write hex values into class names (`bg-[#1a2236]`): a token has a
second value for the dark theme and a hex class does not. Colours that are data, such as a carrier's or a
site's accent, are applied with an inline `style`. If you need a new interface colour, add a token to both
the `@theme` block and the `:root[data-theme='dark']` block.

### Elements of the scene

A scene writes three.js objects as elements (`<mesh>`, `<ringGeometry>`). Those used anywhere are named in
`src/scene/catalogue.ts`; one that is missing works while developing and not in a build, so a test compares the list with the
scenes. A class made with `new` needs no entry.

### Motion, focus and failure

- Panels take `motion` and `AnimatePresence` from `src/components/ui/motion.ts`, not from framer-motion: that file brings
  appearing, leaving and changing. Dragging and `layout` are not in it and would do nothing.
- Motion that only decorates must respect the reduced-motion setting. CSS animations and transitions are
  switched off globally by the `prefers-reduced-motion` block at the end of `src/index.css`, and framer-motion
  follows it through `MotionConfig` in `src/App.tsx`. Motion driven from JavaScript has to ask
  `reducedMotion()` in `src/app/motion.ts`, as the camera rig and the tour do. Vehicles keep moving: that is
  the data.
- Do not remove focus outlines. `:focus-visible` in `src/index.css` draws the ring for keyboard focus.
- A new keyboard shortcut goes in `useShortcuts` in `src/App.tsx` and in the list in
  `src/components/ui/ShortcutsHelp.tsx`, behind the same feature check in both. `keepsKey` in `src/app/layout.ts`
  says which keys a focused field or slider keeps for itself.
- The scene is wrapped in `SceneGuard`. Anything that can fail while drawing should fail there, not take the
  panels down.

### Rendering cost

- Static parts of a building are merged by material when the site is built (`mergeStatic` in
  `src/domains/warehouse/scene/buildings.ts`). A new part that shares a material joins a merged mesh by itself; a part that
  moves must be listed in `userData.shutters`, or it will be baked in place.
- Anything that costs GPU time in proportion to quality belongs behind a tier in `TIERS`
  (`src/scene/quality.ts`). If you change what a frame costs, measure before and after as described in
  [docs/PERFORMANCE.md](docs/PERFORMANCE.md), and say on what hardware.

### Tests

Tests live next to the code as `*.test.ts` (under `src/`, `server/` and `sdk/`) and run in a Node
environment, so keep logic that deserves a test free of the DOM and of three.js where you can;
`src/domains/warehouse/scene/interior/plan.ts`, `resolveConfig` in `src/app/config.ts` and everything in `src/twin/` are
the examples to follow.
The simulation modules are singletons: a test that needs a clean world calls `vi.resetModules()` and imports
them again (see `fresh()` in `src/domains/warehouse/sim/commands.test.ts`). A test has vitest's 5 s. A file that imports the
component tree afresh to draw it takes seconds on a busy machine, and says so at its top with
`vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })`, as `src/components/ui/panels.test.ts` does.

What needs a real page (where the focus goes, what an engine draws, what a screen reader is told) is tested in
`e2e/` with Playwright, as described in [The check in real browsers](#the-check-in-real-browsers). Check the
focus there on the element itself (`document.activeElement`) after each key, as `e2e/focus.spec.ts` does.

Several tests check files that are not code against the code, and fail when the two drift apart: the Chinese
dictionary (`src/i18n/i18n.test.ts`), `docs/openapi.yaml` (`src/domains/warehouse/protocol/openapi.test.ts`), the
deployment config's schema and example in `public/` (`src/app/config.test.ts`), the model file's schema
(`src/domains/model/schema.test.ts`) and the examples in `docs/MODELS.md` (`server/models.test.ts`).

## Recipes

### Add a business as a model

1. Write the model file; [docs/MODELS.md](docs/MODELS.md) describes it. Name it
   under `model` in `public/lindworm.config.json` to see it in the dev server. A view that cannot use it says
   everything that is wrong with it on screen.
2. For one that ships with the build, put it in `src/domains/model/models/` and add its line to `MODELS` in
   `src/domains/model/load.ts` and to `BUILT_IN` in `server/twins.ts`. `src/domains/model/models.test.ts` then runs it
   for hours and checks that every text of it has its Chinese.
3. When something cannot be said in a model, extend the file: `src/twin/model.ts` (the type, the reader and its
   problems), `public/lindworm.model.schema.json`, `docs/MODELS.md`, and whatever draws it in `src/domains/model/`.

### Add a business in code

Only for one that needs a scene or a behaviour of its own that no model file can describe.

1. Make `src/domains/<name>/index.tsx` export an object that implements `Domain` (`src/domain/types.ts`). The compiler
   says what is missing; `src/domains/model/index.tsx` is the shorter example to read.
2. Keep its state as plain JSON in and out (`recording`), and it has replay and recordings. Offer a `projector`, and it
   has the what-if card.
3. Add its line to `DOMAINS` in `src/domains/index.ts`. Nothing in the shell changes.

### Add a translation string

1. Use the English text as the key in code: `t('Trucks on site')`. Placeholders are `{name}` and are filled
   from the second argument: `t('{n} min', { n: 5 })`. A number is written in the language's locale
   (`7,200` in English, `7.200` in German); pass a string to keep one as it is (an id, a year).
2. Add the same key to `src/i18n/zh.ts` with its Chinese text, keeping every placeholder.
3. Pass the string to `t()` as a single-quoted literal, or as the two arms of a conditional
   (`t(done ? 'Loaded' : 'Loading')`). That is how the test finds it.
4. If the text reaches `t()` through a variable instead (a status value, a catalogue name), add it to
   `dataKeys` in `src/i18n/i18n.test.ts`, or the test will report the Chinese entry as unused.
5. If it counts something, write the key in the plural, pass the number as the third argument
   (`t('{n} units', { n }, n)`; a fraction passes its whole), and add the singular to `src/i18n/en.ts` under the
   key and `|one` (`'{n} units|one': '{n} unit'`).
6. Run `npm test`. The translation suite checks for missing entries, unused entries, mismatched
   placeholders, counts without an English singular and counts passed without their number.

### Add an alert rule to the warehouse

Alerts are derived from the world in `src/domains/warehouse/sim/alerts.ts`; nothing reports them. This recipe is for a rule
that belongs in the product. A rule for one deployment is added with a script and needs no change here; see
[docs/EXTENDING.md](docs/EXTENDING.md#an-alert-rule).

1. Add the code to the `AlertCode` union.
2. Put any threshold in `ALERT_RULES`, not inline.
3. In `computeAlerts()`, call `raise(id, code, severity, params, ref, siteId, minAge)` when the condition
   holds.
   - `id` must be stable for as long as the cause lasts and unique to it, for example `held:${truck.id}`.
   - `severity` is a function of the alert's age in minutes, which is how a rule escalates.
   - `minAge` (optional) holds the alert back until the cause has lasted that many minutes.
   - `ref` is what gets selected when the alert is clicked; `siteId` puts it on that site's count.
4. Add a `case` to `alertText` in `src/domains/warehouse/sim/wording.ts`, and the Chinese entry in `src/i18n/zh.ts`.
5. Add a test to `src/domains/warehouse/sim/derived.test.ts`: raised when it should be, cleared when the cause goes.
6. Add a row to the alerts table in `docs/ARCHITECTURE.md`.

The bell, the `alerts` array of `getState()` and the bridge's `alerts` event pick the new rule up without
further changes.

### Add a command to the warehouse

Work from the contract inwards.

1. **Contract.** Add the variant to the `Command` union in `src/domains/warehouse/protocol/contract.ts`. If the action should
   appear in the activity feed, add its code to `EventCode`.
2. **Behaviour.** Add a `case` to `applyCommand` in `src/domains/warehouse/sim/commands.ts`. Follow the existing order: look
   the entity up (`not_found`), validate the fields (`invalid`), accept and do nothing if the requested state
   already holds, refuse if it does not apply now (`invalid_state`), then change the world and call
   `logEvent`.
3. **Wording.** Add a `case` to `eventText` in `src/domains/warehouse/sim/wording.ts` for a new event code, plus the Chinese
   entries. A new `RejectReason` also needs a `case` in `rejectText`.
4. **Interface.** Add a helper to `src/domains/warehouse/sim/actions.ts`, and an `<Action>` button to the
   relevant card in `src/domains/warehouse/panels/details.tsx`. The button handles the busy state and the
   rejection message, and `src/app/command.ts` handles read-only mode and replays.
5. **Live mode.** A command only shows in live mode if its effect is part of an entity's reported state. If
   you added a field, add it to the state type in the contract, publish it in `src/domains/warehouse/backend/mockBackend.ts`
   and apply it in `src/domains/warehouse/sim/remote.ts`.
6. **Tests.** Add cases to `src/domains/warehouse/sim/commands.test.ts` (accepted, repeated, `not_found`, `invalid_state`), and
   to `src/domains/warehouse/sim/source.test.ts` if reported state changed.
7. **Tool.** Give the command an operation tool, so that assistants can use it; see
   [Add a tool](#add-a-tool).
8. **Documentation.** Update the command tables in `docs/INTEGRATION.md`, the schemas in `docs/openapi.yaml`
   and `CHANGELOG.md`. `src/domains/warehouse/protocol/openapi.test.ts` checks the reject reasons and the status codes of the
   YAML against the code, so a new `RejectReason` or status fails the test until the YAML has it.

`server/api.ts` needs no change for a new command: it passes the request body to `applyCommand` and maps the
rejection reason to a status code (a new reason needs an entry in its `STATUS` table). The embed bridge needs
none either, since `command()` forwards whatever it is given.

### Add a feature switch

Every panel and capability that a deployment might not want has a name in `FEATURES`.

1. Add the name to `FEATURES` in `src/app/config.ts`, with a comment if the name does not explain itself. A
   feature is on by default.
2. Decide whether the `compact` and `none` presets keep it, and add it to `PRESET` if they do.
3. Gate it with `has('name')`. Gate every route to the capability, not only the button: the place it is
   mounted in `src/App.tsx`, its keyboard shortcut in `useShortcuts`, and, if the host API can reach it, the
   store action behind it. `interior` is the example to follow: it is checked in the camera controls, the
   site card, the double-click handler, the `I` shortcut and `enterSite` in the store.
4. Add the name to `features.properties` in `public/lindworm.config.schema.json`.
   `src/app/config.test.ts` fails if the schema and `FEATURES` differ.
5. Add a row to the feature table in `docs/INTEGRATION.md`, the name to the list in both READMEs, and an
   entry to `CHANGELOG.md`.

Do not add a way to switch a feature on from the URL. The URL is chosen by whoever frames the page.

### Add a tool

A tool is a named call with a JSON Schema for its arguments, offered to a language model. This recipe is
for a tool that belongs in the product; a deployment adds its own with `addTool`
([docs/EXTENDING.md](docs/EXTENDING.md#a-tool)). First decide which kind it is, because that decides where
it lives:

| The tool | Lives in | `effect` | Offered by |
| --- | --- | --- | --- |
| Changes what happens in the yard | `OPERATION_TOOLS` in `src/domains/warehouse/protocol/tools.ts` | `operation` | The view and the MCP server |
| Reads the view's state, or moves the view | `VIEW_TOOLS` in `src/embed/tools.ts` | `read` or `view` | The view |
| Reads the warehouse backend's snapshot | `READ_TOOLS` in `server/mcpWarehouse.ts` | `read` | The MCP server |
| Asks a gateway about any model | `server/mcpTwin.ts` | `read` | The MCP server, on a gateway |

For an operation tool:

1. It must be a command first; see [Add a command](#add-a-command-to-the-warehouse). A tool never changes state by another
   route.
2. Add the `ToolSpec` to `OPERATION_TOOLS` and a `case` to `toCommand` that maps its input onto the command.
3. Add a title to `TITLES` in `server/mcpWarehouse.ts`. If repeating the call is not harmless, exclude it from the
   `idempotentHint` there, as `depart_truck_now` is.

For a view tool:

1. If the host API cannot already do it, add the method to the `HostApi` type in `src/embed/api.ts`, to its
   implementation in `src/embed/bridge.ts`, to the
   `REMOTE` set if a framing page may call it, and to `LindwormClient` in `sdk/index.ts`. The last one is
   enforced: `COVERS_HOST_API` in that file stops compiling while the client lacks a method of the API.
2. Add the `ToolSpec` to `VIEW_TOOLS` and a `case` to `callTool` that calls the host API and returns
   `{ ok: true, result }` or `{ ok: false, error }`. Do not reach past the API into the store or the world.

For every tool:

- Name it in lower case with underscores, unique across all tools.
- Write the description for the model: what the tool does, when to use it, and what its ids look like.
- The schema is `type: 'object'` with `additionalProperties: false` and its required fields listed.
  `checkInput` understands flat properties of type `string`, `boolean`, `number` and `integer`, with `enum`,
  `minimum` and `maximum`. It does not check nested objects or arrays, so do not use them.
- Set `effect` honestly. A host decides from it whether to ask a person first.
- Answer a bad call with a message the model can act on; do not throw.
- Add tests to `src/embed/tools.test.ts` or `server/mcp.test.ts`. The MCP test lists the server's tools by
  name, so it needs updating when one is added.
- Update the tool tables in `docs/INTEGRATION.md`, the tool names in both READMEs and `CHANGELOG.md`.

### Change a contract in any other way

The warehouse's contract is implemented in several places that must agree: the types in `src/domains/warehouse/protocol/contract.ts`, the
publisher in `src/domains/warehouse/backend/mockBackend.ts`, the consumer in `src/domains/warehouse/sim/remote.ts`, the summary for assistants
(`summariseSnapshot` in `src/domains/warehouse/protocol/tools.ts`), and the description in `docs/openapi.yaml`.
`src/domains/warehouse/sim/source.test.ts` runs a backend and a client against each other and is the place to prove a change
end to end; `src/domains/warehouse/protocol/openapi.test.ts` checks the YAML against the code.

Contract version 2 is in `src/twin/protocol.ts`: its publisher is `server/twin.ts`, its consumer
`src/domains/model/twin.ts`, and `docs/MODELS.md` describes it. It must stay the same for every model.

## Commits and pull requests

- Keep a pull request to one change. A refactor and a feature are two pull requests.
- Write the commit summary in the imperative, under about 70 characters ("Hold trucks at the gate when the
  bay is closed"). Use the body to say why, if it is not obvious.
- In the description, say what changed and how you checked it. For anything visual, attach a screenshot or a
  short recording, in both themes if the change touches colours.
- New logic comes with a test. New interface text comes with its Chinese entry.
- Update `CHANGELOG.md` under an "Unreleased" heading, and the documents in `docs/` when behaviour they
  describe changes.
- `npm run check` must pass. Where the download outgrows its limit for a good reason, raise it in `e2e/check-size.mjs` in the same change.

## Reporting bugs

Open an issue with what you did, what you expected and what happened, the browser and operating system, and
whether you were in demo or live mode. A link copied from the address bar reproduces the view you were
looking at. For security problems see [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
