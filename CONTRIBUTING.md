# Contributing

Thanks for taking an interest in WareTrack. This file covers how to set the project up, the conventions the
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
npm run check      # type-check, lint, test, build
npm run build:api  # only needed if you touched server/ or src/backend/
```

CI runs the same steps: `typecheck`, `lint`, `test`, `build`, `build:api`.

Things that help while developing:

| Helper | What it does |
| --- | --- |
| `window.__wt` | Dev builds only. `__wt.world`, `__wt.cam`, `__wt.store`, `__wt.step(20)` to fast-forward 20 seconds, `__wt.frame()` to render one frame |
| `?stats` | Frame rate, frame time, draw calls and triangles |
| `?bg` | Dev server only. Keeps the frame loop running while the tab is in the background |
| `PORT` environment variable | Port for `npm run dev` (default 5173) |
| `npm run test:watch` | Vitest in watch mode |
| `/embed-demo.html` | A stand-in host page for the embed API |

## Ground rules

- **Keep the read/write split.** The scene and the panels only read `world` (`src/sim/world.ts`). Only a
  `WorldSource` writes it. A new operator action is a command, not a direct mutation from a component.
- **The backend reports business state, the client animates.** Do not add coordinates, headings or speeds to
  the contract.
- **Procedural geometry only.** No model files and no image assets for the scene. Build shapes with `Kit`
  (`src/scene/kit.ts`) so a model is one vertex-coloured mesh, instance what repeats, and draw signage onto a
  canvas (`src/scene/materials.ts`).
- **The reference backend stays a reference.** It exists to develop and demonstrate against. Authentication
  and persistence belong in a real backend, not in `server/`.

## Code conventions

These are what the repository does today. Match the surrounding code.

### TypeScript

Strict mode is on (the TypeScript 6 default), and the `tsconfig` files add:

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
- Everything said about the live world (statuses, summaries, feed entries, alerts, rejection messages) is
  worded in `src/sim/wording.ts`, not in components.
- Business data is not translated: site names, carriers, people, bay labels and ids are shown as they come.

### Colours

Interface colours come from the theme tokens in `src/index.css` (`bg-card`, `text-ink`, `border-line`,
`text-brand`, `bg-ok-bg`, and so on). Do not write hex values into class names (`bg-[#1a2236]`): a token has a
second value for the dark theme and a hex class does not. Colours that are data, such as a carrier's or a
site's accent, are applied with an inline `style`. If you need a new interface colour, add a token to both
the `@theme` block and the `:root[data-theme='dark']` block.

### Tests

Tests live next to the code as `*.test.ts` (under `src/` and `server/`) and run in a Node environment, so
keep logic that deserves a test free of the DOM and of three.js where you can; `src/scene/interior/plan.ts`
is the model. The simulation modules are singletons: a test that needs a clean world calls
`vi.resetModules()` and imports them again (see `fresh()` in `src/sim/commands.test.ts`).

## Recipes

### Add a translation string

1. Use the English text as the key in code: `t('Trucks on site')`. Placeholders are `{name}` and are filled
   from the second argument: `t('{n} min', { n: 5 })`.
2. Add the same key to `src/i18n/zh.ts` with its Chinese text, keeping every placeholder.
3. Pass the string to `t()` as a single-quoted literal, or as the two arms of a conditional
   (`t(done ? 'Loaded' : 'Loading')`). That is how the test finds it.
4. If the text reaches `t()` through a variable instead (a status value, a catalogue name), add it to
   `dataKeys` in `src/i18n/i18n.test.ts`, or the test will report the Chinese entry as unused.
5. Run `npm test`. The translation suite checks for missing entries, unused entries and mismatched
   placeholders.

### Add an alert rule

Alerts are derived from the world in `src/sim/alerts.ts`; nothing reports them.

1. Add the code to the `AlertCode` union.
2. Put any threshold in `ALERT_RULES`, not inline.
3. In `computeAlerts()`, call `raise(id, code, severity, params, ref, siteId, minAge)` when the condition
   holds.
   - `id` must be stable for as long as the cause lasts and unique to it, for example `held:${truck.id}`.
   - `severity` is a function of the alert's age in minutes, which is how a rule escalates.
   - `minAge` (optional) holds the alert back until the cause has lasted that many minutes.
   - `ref` is what gets selected when the alert is clicked; `siteId` puts it on that site's count.
4. Add a `case` to `alertText` in `src/sim/wording.ts`, and the Chinese entry in `src/i18n/zh.ts`.
5. Add a test to `src/sim/derived.test.ts`: raised when it should be, cleared when the cause goes.
6. Add a row to the alerts table in `docs/ARCHITECTURE.md`.

The bell, the `alerts` array of `getState()` and the bridge's `alerts` event pick the new rule up without
further changes.

### Add a command

Work from the contract inwards.

1. **Contract.** Add the variant to the `Command` union in `src/protocol/contract.ts`. If the action should
   appear in the activity feed, add its code to `EventCode`.
2. **Behaviour.** Add a `case` to `applyCommand` in `src/sim/commands.ts`. Follow the existing order: look
   the entity up (`not_found`), validate the fields (`invalid`), accept and do nothing if the requested state
   already holds, refuse if it does not apply now (`invalid_state`), then change the world and call
   `logEvent`.
3. **Wording.** Add a `case` to `eventText` in `src/sim/wording.ts` for a new event code, plus the Chinese
   entries. A new `RejectReason` also needs a `case` in `rejectText`.
4. **Interface.** Add a helper to `src/sim/actions.ts` and an `<Action>` button to the relevant card in
   `src/components/warehouse/details.tsx`. The button handles the busy state and the rejection message.
5. **Live mode.** A command only shows in live mode if its effect is part of an entity's reported state. If
   you added a field, add it to the state type in the contract, publish it in `src/backend/mockBackend.ts`
   and apply it in `src/sim/remote.ts`.
6. **Tests.** Add cases to `src/sim/commands.test.ts` (accepted, repeated, `not_found`, `invalid_state`), and
   to `src/sim/source.test.ts` if reported state changed.
7. **Documentation.** Update the command tables in `docs/INTEGRATION.md`, the schemas in `docs/openapi.yaml`
   and `CHANGELOG.md`.

`server/api.ts` needs no change: it passes the request body to `applyCommand` and maps the rejection reason
to a status code. The embed bridge needs none either, since `command()` forwards whatever it is given.

### Change the contract in any other way

The contract is implemented in four places that must agree: the types in `src/protocol/contract.ts`, the
publisher in `src/backend/mockBackend.ts`, the consumer in `src/sim/remote.ts`, and the description in
`docs/openapi.yaml`. `src/sim/source.test.ts` runs a backend and a client against each other and is the
place to prove a change end to end.

## Commits and pull requests

- Keep a pull request to one change. A refactor and a feature are two pull requests.
- Write the commit summary in the imperative, under about 70 characters ("Hold trucks at the gate when the
  bay is closed"). Use the body to say why, if it is not obvious.
- In the description, say what changed and how you checked it. For anything visual, attach a screenshot or a
  short recording, in both themes if the change touches colours.
- New logic comes with a test. New interface text comes with its Chinese entry.
- Update `CHANGELOG.md` under an "Unreleased" heading, and the documents in `docs/` when behaviour they
  describe changes.
- `npm run check` must pass.

## Reporting bugs

Open an issue with what you did, what you expected and what happened, the browser and operating system, and
whether you were in demo or live mode. A link copied from the address bar reproduces the view you were
looking at. For security problems see [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
