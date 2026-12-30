import { checkInput, type ToolSpec } from '../src/embed/toolSpec.ts'
import { COMMAND_ANSWERS } from '../src/twin/httpFeed.ts'
import type { TwinMap } from './map.ts'
import { askBackend, postCommand, Refusal, Shown, type McpKit } from './mcpCore.ts'
import type { Thing, TwinOverview } from './twin.ts'

/** Where the page that draws the map is asked for. */
const MAP_PAGE = 'ui://lindworm/map'

/** What the model is told of a map it cannot see. */
function inWords({ clock, simulated, places, things, more = 0, alerts, about }: TwinMap) {
  const unheard = things.filter((t) => !t.known).length
  return [
    `The map is shown, as of ${clock}${simulated ? ' of a simulated demo' : ''}: ${things.length + more} things in ${places.map((p) => p.name).join(', ')}.`,
    more ? `${more} of them are not drawn; one place at a time shows more.` : '',
    unheard ? `Nothing has been reported yet of ${unheard}.` : '',
    about ? `Pointed out: ${about.id} (${about.label})${about.state === null ? '' : `, ${about.state}`}.` : '',
    alerts.length ? `Open alerts: ${alerts.slice(0, 5).map((a) => a.text).join('; ')}${alerts.length > 5 ? `; and ${alerts.length - 5} more` : ''}.` : 'No open alerts.',
  ].filter(Boolean).join(' ')
}

/** Most things one answer lists: past it a model reads a long list badly, and is better told to narrow it down. */
const LISTED = 200

/**
 * What an assistant without a view may ask of a modelled twin, whatever it is of: its gateway says what there is
 * (`GET /overview`), and the tools are described from that. `page` is the document that draws its map in the conversation
 * (`mapView/`); without it there is none.
 */
export async function twinKit(base: string, { readOnly = false, fetcher = fetch, page }: { readOnly?: boolean; fetcher?: typeof fetch; page?: string } = {}): Promise<McpKit> {
  const root = base.replace(/\/$/, '')
  const { model, places, types } = await askBackend<TwinOverview>(root, '/overview', fetcher)
  const about = model.about ?? model.title
  const place = { type: 'string', enum: places.map((p) => p.id), description: `Only this place: ${places.map((p) => `${p.id} is ${p.name}`).join(', ')}.` }
  const type = { type: 'string', enum: Object.keys(types), description: 'Only things of this type.' }
  const commands = Object.entries(types).flatMap(([name, t]) => Object.entries(t.commands ?? {}).map(([command, label]) => ({ name, command, label })))

  const OVERVIEW: ToolSpec = {
    name: 'get_overview',
    description: `Read the current state of ${about}: the clock, the key figures of the whole and of each place, how many things of each type there are and in what state, the open alerts and the latest events. Call this before answering questions or sending a command. "simulated": true means a demo, with nothing real behind it. A figure that is null has not been reported.`,
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
    effect: 'read',
  }
  const LIST: ToolSpec = {
    name: 'list_things',
    description: `List things with their state and readings, narrowed down by type, place or state. Readings by type: ${Object.entries(types).map(([name, t]) => `${name}: ${Object.entries(t.properties).map(([key, label]) => `${key} = ${label}`).join(', ')}`).join('; ')}. A reading that is null has not been reported.`,
    input_schema: { type: 'object', properties: { type, place, status: { type: 'string', description: 'Only things in this state, by the names get_overview counts them under.' }, id: { type: 'string', description: 'Only this one.' } }, additionalProperties: false },
    effect: 'read',
  }
  const OPERATE: ToolSpec = {
    name: 'operate',
    description: `Give a command to one thing. Commands by type: ${commands.map((c) => `${c.name}: ${c.command} (${c.label})`).join('; ')}. One that does not fit the thing's state is refused.`,
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'The id of the thing, as list_things gives it.' }, command: { type: 'string', enum: [...new Set(commands.map((c) => c.command))] }, inputs: { type: 'object', description: 'What the command has to be told, by name, where its description lists inputs.' } }, required: ['id', 'command'], additionalProperties: false },
    effect: 'operation',
  }
  const MAP: ToolSpec = {
    name: 'show_map',
    description: `Show the person a live map of ${about}, drawn from above: every thing where it is, coloured by its state. They can pick a thing on it and read its figures. Use it when they ask to see the place, where something is or how things stand; to answer a question yourself, use the other tools. It needs no second call to stay up to date.`,
    input_schema: { type: 'object', properties: { place, thing: { type: 'string', description: 'The id of a thing to point out, as list_things gives it.' } }, additionalProperties: false },
    effect: 'view',
  }

  return {
    title: `Lindworm: ${model.title}`,
    instructions: `Tools for ${about}. Read with get_overview before acting. Commands are requests to the backend: "accepted" means it will happen, and the result shows on the next read.`,
    tools: [
      { ...OVERVIEW, title: 'Overview' },
      { ...LIST, title: 'List things' },
      ...(page === undefined ? [] : [{ ...MAP, title: 'Show the map', page: MAP_PAGE }]),
      ...(commands.length && !readOnly ? [{ ...OPERATE, title: 'Give a command' }] : []),
    ],
    ...(page === undefined ? {} : { pages: [{ uri: MAP_PAGE, name: 'map', description: `A live map of ${about}`, html: page }] }),
    async call(name, input) {
      if (name === MAP.name) {
        const asked = checkInput(MAP, input) as Record<string, string>
        const map = await askBackend<TwinMap>(root, `/map?${new URLSearchParams(asked)}`, fetcher)
        // One that is not there, or no longer, does not keep the rest from being shown.
        const missing = asked.thing !== undefined && !map.about ? `There is no thing "${asked.thing}" to point out; list_things has their ids. ` : ''
        return new Shown(missing + inWords(map), map)
      }
      if (name === OPERATE.name) {
        const { id, command, inputs } = checkInput(OPERATE, input)
        const answer = await postCommand(root, { type: 'command', entity: id, command, ...(inputs ? { inputs } : {}) }, [...COMMAND_ANSWERS, 503], fetcher)
        if (!answer.ok) throw new Refusal(`Rejected: ${answer.reason}.`)
        return 'Accepted. The change will show in list_things shortly.'
      }
      if (name === OVERVIEW.name) {
        checkInput(OVERVIEW, input)
        return askBackend<TwinOverview>(root, '/overview', fetcher)
      }
      const { id, ...asked } = checkInput(LIST, input) as Record<string, string>
      const things = (await askBackend<Thing[]>(root, `/things?${new URLSearchParams(asked)}`, fetcher)).filter((t) => id === undefined || t.id === id)
      return things.length > LISTED ? { things: things.slice(0, LISTED), more: things.length - LISTED, hint: 'Narrow it down by type, place or status.' } : things
    },
  }
}
