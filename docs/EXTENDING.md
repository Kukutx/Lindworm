# Extending WareTrack

This document covers what a deployment can add to the view without changing its source, and, just as
important, what it cannot. The code is in `src/app/extensions.ts`; the pieces it wires together are named in
each section.

There are two routes, and the difference between them is the difference between data and behaviour.

| Route | For | How |
| --- | --- | --- |
| The config file | Data: which sites there are, carriers, products, languages and wording, alert thresholds | Fields of `waretrack.config.json` (or `window.WARETRACK_CONFIG`) |
| An extension script | Behaviour: alert rules and tools. It can also do everything the config file can | A function pushed onto `window.WARETRACK_EXTENSIONS` before the app loads |

Both are applied once, at start-up, in `boot()` in `src/main.tsx`: first the config file, then the scripts,
and only then does the world start and anything get drawn. Nothing can be added later in the life of the
page.

Extensions change one view. The MCP server (`server/mcp.ts`) does not read the config file and has no
extension mechanism.

## Through the config file

The config file is described in [INTEGRATION.md](INTEGRATION.md#configuration).
`public/waretrack.config.schema.json` is its JSON Schema, and `public/waretrack.config.example.json` shows
the catalogue, language and alert fields below in use.

### Which sites there are

The build knows five sites. A deployment that has fewer switches the others off:

```json
{
  "sites": {
    "WH-01": { "name": "Suzhou DC" },
    "WH-04": { "enabled": false },
    "WH-05": { "enabled": false }
  }
}
```

What happens to a site that is switched off:

- Its block of the city is drawn as ordinary city, and the world is built for the sites that remain: no
  docks, chargers, forklifts, trucks or pallets of that site exist.
- Nothing lists, counts, draws or accepts it: the site selector, the minimap, the KPI cards, the network
  overview, the tour, search, links (`?site=`, `?inside=`), and `goToSite()` and `enterSite()`, which return
  `false` for it. Keys `1` to `5` go to the first to fifth of the sites that remain.
- The view opens on the first site that remains.
- The tools still enumerate all five ids in their schemas. A `go_to_site` call for a site that is switched
  off answers `unknown site`, and `enter_building` answers `cannot step inside that site`.

What does not change:

- Ids. A site keeps its id, and docks, chargers, forklifts and pallets keep the ids they have with every
  site on: forklift and pallet numbering skips the missing sites. A backend's ids keep their meaning.
- What a backend sends. Messages about a switched-off site's docks, trucks and forklifts are ignored, like
  any id the view does not know.

Switching every site off is treated as a mistake and keeps them all. Sites can be switched off and renamed
(`name`, `address`, `kind`); they cannot be added, moved or given another layout. See
[what cannot be extended](#what-cannot-be-extended-without-changing-the-source-yet).

### Carriers and products

```json
{
  "catalog": {
    "carriers": {
      "sf-express": { "name": "SF Express", "color": "#d0021b", "tagline": "Fast and sure" }
    },
    "products": {
      "tea": { "name": "Green Tea 500 g", "category": "Food", "look": "white" }
    }
  }
}
```

The keys are the ids the backend sends: `carrier` on a truck, `product` on an inventory line.

A carrier:

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Shown in panels and painted on the trailer |
| `color` | yes | Livery colour, as a six-digit hex colour such as `#d0021b` |
| `tagline` | no | Second line on the trailer. Empty by default |
| `legal` | no | Full name on the truck's detail card. Defaults to `name` |
| `cab` | no | Cab colour, six-digit hex. Defaults to the pale cab of the built-in fleets |

A product:

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Shown in inventory lists and on racks |
| `category` | no | Defaults to `General` |
| `look` | no | Which of the three pallet models stands for it: `cardboard`, `blue` or `white`. Defaults to `cardboard` |
| `sku` | no | Defaults to the key in upper case |
| `unitKg` | no | Weight of one unit, a positive number. Defaults to 1 |

What happens:

- A truck whose `carrier` is an added id is drawn in that colour with the carrier's name and tagline on the
  trailer, and the carrier's name and colour are used in the panels, the timeline and the minimap. The mark
  beside the name is the default one, in the carrier's colour, not a logo of its own.
- In the demo, added carriers take their turn on the road beside the built-in ones.
- An added product is shown wherever a backend reports it: in a site's inventory, as rack loads indoors, and
  in low-stock alerts. The demo's own stock is fixed and does not use added products.
- An id that already exists is replaced, including a built-in one. That is how to rename or recolour one of
  the four built-in carriers.

What is checked:

- A carrier without a `name`, or whose `color` is not a six-digit hex colour, is left out. A colour name such
  as `red` does not count. A warning on the console says which one and why.
- A product without a `name` is left out, with a warning. An unknown `look` becomes `cardboard`.
- A carrier or product that a backend sends and that is still not in the catalogue is handled as before: the
  truck is drawn in the first carrier's livery, the inventory line is left out, and each is reported once on
  the browser console.

### Languages

English and Chinese are built in. A language is added whole:

```json
{
  "language": "ja",
  "languages": {
    "ja": {
      "label": "日本語",
      "locale": "ja-JP",
      "messages": {
        "Stock on hand": "在庫",
        "Docked trucks": "接車中のトラック",
        "{n} sites": "{n} 拠点"
      }
    }
  }
}
```

| Field | Meaning |
| --- | --- |
| `label` | What the language switch shows. Defaults to the code in upper case |
| `locale` | BCP 47 tag: set on the document, for screen readers and font selection, and the locale numbers, percentages and times are written in (`7.200 kg` for `de-DE`). Defaults to the code; a tag the browser has no data for gives English figures |
| `messages` | English source string to translation |

How it behaves:

- The language switch in the top bar lists every registered language. `?lang=ja`, `setLanguage('ja')` and
  `"language": "ja"` in the config all work once the language is registered, and are ignored if it is not.
- The keys of `messages` are the English strings the interface uses, exactly, including placeholders such as
  `{n}`. The full list is the set of keys in `src/i18n/zh.ts`. Keep each placeholder in the translation; a
  placeholder that is left out simply drops its value.
- A string with no translation is shown in English, so a language can be added a panel at a time.
- A string that counts something has one entry per form the language needs: the key, a bar and the plural
  category `Intl.PluralRules` gives for the locale. Polish, for instance: `"{n} units|one": "{n} sztuka"`,
  `"{n} units|few": "{n} sztuki"` and `"{n} units": "{n} sztuk"`. The plain key serves every number without a
  form of its own, so a language with one form (Chinese, Japanese) needs only that. The strings that count are
  those with an English singular in `src/i18n/en.ts`. The forms you give are yours: changing the plain wording
  later, in any language, keeps them, so change them with it.
- Up to 0.1.8, four counts had a separate string for one, and those keys are gone: a translation or rewording of
  `"1 pallet staged"`, `"1 forklift working"`, `"1 metre to go"` or
  `"An extension could not be loaded and was skipped"` is no longer used. Give it as `"{n} pallets staged|one"`,
  `"{n} forklifts working|one"`, `"{n} metres to go|one"` and
  `"{n} extensions could not be loaded and were skipped|one"` instead (the category your language gives 1,
  `one` in most); a language with one form needs only the plain key.
- Product names and categories, and the text of custom alerts, also go through the dictionary, so they can
  be translated by using their English text as the key.
- Business data is not translated: site names, carrier names, people, bay labels and ids are shown as they
  come. Lettering painted in the scene is not translated either.

Nothing checks a deployment's `messages` against the interface: a key that matches no string is silently
unused.

### Rewording an existing language

```json
{
  "messages": {
    "zh": { "Stock on hand": "现有库存" }
  }
}
```

`messages` is keyed by language code and then by the English source string. The entries are laid over the
language's dictionary.

Two things to know:

- English can be reworded in the same way, under `"en"`. The English string is the key, so its dictionary
  holds only the singulars of its counts (`src/i18n/en.ts`), and anything not listed is shown as written.
  Rewording a count drops its built-in singular unless that is reworded too (`"{n} units|one"`). A string
  listed as it is, as a translation tool's export of English lists every one, changes nothing.
- `messages` only rewords a language that exists. An entry under a code that is not registered is ignored;
  add the language under `languages` first.

### Alert thresholds

```json
{
  "alerts": { "batteryWarning": 25, "heldCriticalMinutes": 15 }
}
```

These are the thresholds of the built-in rules (`ALERT_RULES` in `src/sim/alerts.ts`):

| Name | Default | Meaning |
| --- | --- | --- |
| `heldCriticalMinutes` | 10 | A truck held at the gate becomes critical after this many minutes |
| `stalledMinutes` | 3 | A docked truck with work left and no forklift is reported after this long |
| `batteryWarning` | 20 | A forklift away from its charger below this percentage is a warning |
| `batteryCritical` | 10 | Below this percentage it is critical |
| `siteFull` | 90 | A site at or above this percentage of capacity is reported |

A value must be a number that is zero or more. A name that is not in the table, and a value that is not such
a number, are ignored without a message. The built-in rules themselves cannot be switched off from the
config file; a new rule needs a script.

## Through a script

Behaviour needs code. A deployment defines `window.WARETRACK_EXTENSIONS`, an array of functions, before the
app loads. Each function is called once with the extension API:

```ts
interface ExtensionApi {
  addCarrier(id: string, carrier: CarrierInput): void
  addProduct(key: string, product: ProductInput): void
  addLanguage(code: string, options: { label?: string; locale?: string; messages?: Record<string, string> }): void
  addAlertRule(rule: AlertRule): void
  addTool(spec: ToolSpec, run: ToolHandler): void
  alertRules: typeof ALERT_RULES   // the thresholds above, to read or to change
}
```

`addCarrier`, `addProduct` and `addLanguage` do what the config fields do, with the same checks.

### Loading a script

There are two ways to get an extension to run.

**Name it in the config file.** List ES modules under `extensions`; each is loaded at start-up and its
default export is called with the extension API. Relative URLs are resolved from the page.

```json
{ "extensions": ["./waretrack.extensions.js"] }
```

```js
// waretrack.extensions.js, served beside index.html
export default (wt) => {
  // calls to wt.addAlertRule, wt.addTool and so on
}
```

A module on another origin needs CORS headers, as any module import does. One that cannot be loaded, or has
no default export, is skipped: it is reported on the console, listed in `getState().startup.skipped` and
said on screen until dismissed. The modules load together, and one that has not arrived within 10 seconds is
skipped so the view can start. Their default exports run in the order listed, but each module's own
top-level code runs as it arrives, in no set order; and the browser cannot cancel one that was skipped, so if
it arrives later its top-level code still runs while its default export is not called. Keep the work in the
default export.

**Or push it onto a global before the app loads.** A deployment that templates its own `index.html` can add
an ordinary script anywhere in the page:

```html
<script src="/waretrack.extensions.js"></script>
```

```js
;(window.WARETRACK_EXTENSIONS ||= []).push((wt) => {
  // the same calls
})
```

An ordinary script runs before the app's module script. One loaded with `type="module"`, `defer` or `async`
may run too late and would then be ignored; use the config field for a module.

Extensions from the global run first, then the modules from the config, in the order listed.

An entry that is not a function is skipped. A function that throws is reported on the console
(`[waretrack] an extension failed to load and was skipped`) and the others still run; the view starts either
way.

### An alert rule

A rule is a function that looks at the world and raises what it finds. It runs beside the built-in rules.

```js
;(window.WARETRACK_EXTENSIONS ||= []).push((wt) => {
  wt.addAlertRule(({ world, raise }) => {
    for (const truck of world.trucks) {
      if (truck.phase !== 'working' || truck.flow !== 'inbound') continue
      if (truck.total - truck.done < 4) continue
      raise({
        id: `backlog:${truck.id}`,
        severity: 'info',
        text: `${truck.id} still has a long way to go`,
        ref: { kind: 'truck', id: truck.id },
        siteId: truck.siteId,
        minAge: 5,
      })
    }
  })
})
```

What `raise` takes:

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Stable for as long as the cause lasts, and unique to it. It is prefixed with `custom:`, so it cannot collide with a built-in alert |
| `text` | yes | What the alert says |
| `severity` | no | `critical`, `warning` or `info`. Anything else is `info` |
| `ref` | no | `{ kind, id }` of what to select when the alert is clicked |
| `siteId` | no | Puts the alert on that site's count |
| `minAge` | no | Holds the alert back until its cause has lasted this many minutes |

How it behaves:

- The alert appears in the bell with the built-in ones, in the `alerts` array of `getState()` with the code
  `custom`, and in the `alerts` event. It clears when the rule stops raising it.
- A call without a string `id` and a string `text` is ignored.
- `text` is looked up in the current language's dictionary, so a fixed sentence can be translated by
  registering it as a key. A sentence with an id or a number in it is a different key each time.
- A rule that throws is skipped, and the built-in alerts still come through. It is reported on the console
  once, not every time alerts are worked out.
- A rule runs every time alerts are worked out. Keep it cheap, and only read `world`: writing to it breaks
  the rule that only a `WorldSource` does.

The shape of `world` is the view's internal state (`World` in `src/sim/world.ts`, with the types in
`src/types/index.ts`). It is not a published interface, there are no type declarations for it outside the
repository, and it can change between versions. A rule that needs only what `getState()` reports is better
written as a tool or in the host.

### A tool

A tool is a named call an assistant can make; see
[Tools for an assistant](INTEGRATION.md#tools-for-an-assistant).

```js
;(window.WARETRACK_EXTENSIONS ||= []).push((wt) => {
  wt.addTool(
    {
      name: 'count_trucks',
      description: 'Counts the trucks at a site that are in a given status.',
      input_schema: {
        type: 'object',
        properties: {
          site: { type: 'string', description: 'Site id, for example "WH-01".' },
          status: { type: 'string', enum: ['working', 'enroute'] },
        },
        required: ['site'],
        additionalProperties: false,
      },
      effect: 'read',
    },
    (input, api) => ({
      count: api.getState().trucks.filter((t) => t.site === input.site && (!input.status || t.status === input.status)).length,
    }),
  )
})
```

How it behaves:

- The tool is listed by `tools()` with the built-in ones and run by `callTool`.
- Input is checked against `input_schema` before the handler runs, with the same checker as the built-in
  tools: required fields, flat properties of type `string`, `boolean`, `number` or `integer`, `enum`,
  `minimum` and `maximum`, and no unknown fields. Nested objects and arrays are not checked.
- The handler is given the checked input and the host API. Whatever it returns, or the value its promise
  resolves to, becomes `{ ok: true, result }`. If it throws, the answer is `{ ok: false, error }`.
- A built-in tool cannot be replaced: a spec with a built-in name is ignored. Adding a second tool under the
  name of an earlier added one replaces it.

About `effect`:

- Set it honestly. A host decides from it whether to ask a person first.
- In a read-only view `tools()` leaves out every tool whose effect is `operation`, added ones included, and
  `callTool` answers `rejected: forbidden` for one called by name. So an added tool that changes something
  must say so in its `effect`; one marked `read` or `view` is run whatever it does.

## What cannot be extended without changing the source yet

- **New sites, and the shape of the existing ones.** A deployment can switch sites off and rename them. It
  cannot add a sixth, move one, or give one another layout or building. Each site's layout (doors, bays,
  chargers, gates, staging slots) and its place in the city are code in `src/data/sites.ts`, its building
  style is code in `src/scene/buildings.ts`, its hall dimensions are in `src/scene/interior/plan.ts`, the
  `SiteId` type is still the fixed five ids `WH-01` to `WH-05`, and the tools' schemas and the MCP server
  list those five.
- **The operator commands.** There are four, defined by the contract (`Command` in
  `src/protocol/contract.ts`) and carried out by the backend. An added tool can call them; it cannot define a
  fifth.
- **Panels.** Every panel can be switched off with a feature switch. None can be added. A host that needs
  its own panel draws it in its own page, beside or over the frame, and drives the view through the host
  API.
- **One view per page.** There is one world per page. Several views means several iframes.
- **English wording.** It can be translated into other languages, not replaced.
- **Models and marks.** A product is drawn with one of three pallet models, and an added carrier gets the
  default mark. New models and marks are drawn in `src/scene/models.ts` and `src/scene/materials.ts`.
- **The activity feed.** Its entries are the contract's event codes, worded in `src/sim/wording.ts`. A
  deployment cannot add a code.
- **The MCP server.** Its tools are fixed in `server/mcpCore.ts`.

For changes of these kinds, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Trust

The config file and extension scripts are the deployment's own data and code. The view applies them without
further checks than the ones described here, and a script runs with the same privileges as the app itself.
Protect write access to both as you would protect the application. See [SECURITY.md](../SECURITY.md).
