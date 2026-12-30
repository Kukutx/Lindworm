import type { TwinMap } from '../map.ts'
import { draw, esc, heightFor, legendOf, shownIn } from './draw.ts'
import { Host, type ToolAnswer } from './host.ts'
import { wordsFor, type Words } from './words.ts'

/**
 * The map of a twin as a client shows it in the conversation: it is handed what `show_map` answered, draws it, and asks
 * again every few seconds while it is on screen. It runs in a sandbox that lets it load nothing, so all of it is in the
 * one document `build.ts` makes. It gives no commands: those stay with the assistant, where the client asks the person.
 */
const EVERY_MS = 5000
/** Rows of each list under the map. */
const ROWS = 6

const root = document.documentElement
const app = document.getElementById('app')!
const part = <T extends HTMLElement = HTMLElement>(name: string) => app.querySelector<T>(`[data-part="${name}"]`)!

let words: Words = wordsFor()
let map: TwinMap | null = null
/** What the call that opened it asked for: its place is as far as the view goes. */
let asked: { place?: string } = {}
let shot: { place?: string; floor?: string } = {}
/** All the places there are to choose from, and whether the map of them all leaves things out: then one place is asked for by itself. */
let places: TwinMap['places'] = []
let cut = false
let picked: string | undefined
let stale = false
let onScreen = true
let asking = false

const host = new Host({
  input: (args) => {
    asked = typeof args.place === 'string' ? { place: args.place } : {}
  },
  answer: (answer) => take(answer, true),
  cancelled: () => map || say(words.cancelled),
  context: dress,
  closing: () => clearInterval(timer),
})

function say(text: string) {
  app.innerHTML = `<p class="note" role="status">${esc(text)}</p>`
}

/** Light or dark, and the client's own colours and letters, where it says. */
function dress() {
  const { theme, styles, locale, displayMode, containerDimensions } = host.context
  if (theme) root.dataset.theme = theme
  for (const [key, value] of Object.entries(styles?.variables ?? {})) if (key.startsWith('--') && value) root.style.setProperty(key, value)
  words = wordsFor(locale)
  root.lang = words === wordsFor('zh') ? 'zh' : 'en'
  root.toggleAttribute('data-fill', displayMode === 'fullscreen' || containerDimensions?.height !== undefined)
  if (map) build()
  else say(words.waiting)
}

const isMap = (v: unknown): v is TwinMap => typeof v === 'object' && v !== null && Array.isArray((v as TwinMap).things) && Array.isArray((v as TwinMap).places)

function take(answer: ToolAnswer, first = false, scope = asked.place, wanted?: string) {
  if (answer.isError || !isMap(answer.structuredContent)) {
    if (!map) return say(`${words.failed} ${answer.content?.find((c) => c.type === 'text')?.text ?? ''}`)
    stale = true
    return paint()
  }
  map = answer.structuredContent
  stale = false
  if (scope === asked.place) {
    places = map.places
    cut = !!map.more
  } else map.places = places
  if (!first) {
    // It has gone in the meantime: the rest goes on without it.
    if (wanted !== undefined && wanted === picked && !map.about) picked = undefined
    return paint()
  }
  picked = map.about?.id
  look(picked)
  build()
}

/** Goes to where a thing is, where that is not in sight; a building opens at a storey, as all of them at once are none. */
function look(id?: string) {
  const thing = map!.things.find((t) => t.id === id)
  if (places.length === 1) shot.place = places[0].id
  if (thing?.place && !shownIn(map!, shot).includes(thing)) shot = { place: thing.place, ...(thing.floor === undefined ? {} : { floor: thing.floor }) }
  const floors = places.find((p) => p.id === shot.place)?.floors
  if (!floors) delete shot.floor
  else if (!floors.some((f) => f.id === shot.floor)) shot.floor = floors[0].id
}

async function refresh() {
  if (!map || asking || !host.can.serverTools || !onScreen || document.hidden) return
  asking = true
  const place = cut && shot.place !== undefined ? shot.place : asked.place
  const thing = picked
  try {
    take(await host.ask<ToolAnswer>('tools/call', { name: 'show_map', arguments: { ...(place === undefined ? {} : { place }), ...(thing === undefined ? {} : { thing }) } }), false, place, thing)
  } catch {
    stale = true
    paint()
  }
  asking = false
}
const timer = setInterval(refresh, EVERY_MS)
/** Asks at once, after what is being asked already: that was before something was chosen. */
async function refreshNow() {
  while (asking) await new Promise((next) => setTimeout(next, 50))
  await refresh()
}

async function pick(id: string | undefined) {
  if (id === picked) return
  picked = id
  if (map) delete map.about
  look(id)
  paint()
  await refreshNow()
  // Another may have been picked in the meantime.
  if (id !== picked || !host.can.updateModelContext) return
  const about = map?.about
  const text = about ? `On the map the person has picked ${about.id} (${about.label})${about.state === null ? '' : `, ${about.state}`}: ${about.readings.map((r) => `${r.label} ${r.text ?? 'not reported'}`).join(', ')}.` : ''
  host.ask('ui/update-model-context', { content: text ? [{ type: 'text', text }] : [] }).catch(() => {})
}

/** The frame, made once: what is in it changes every few seconds, and what somebody is typing or has open does not. */
function build() {
  const options = [
    ...(places.length > 1 ? [`<option value="">${esc(words.all)}</option>`] : []),
    ...places.flatMap((p, i) => (p.floors ?? [null]).map((f, j) => `<option value="${i}${f ? `:${j}` : ''}">${esc(f ? `${p.name} · ${f.name}` : p.name)}</option>`)),
  ]
  const modes = host.context.availableDisplayModes ?? []
  const full = host.context.displayMode === 'fullscreen'
  app.innerHTML = `
    <header>
      <h1>${esc(map!.title)}</h1><span data-part="clock"></span>
      <span class="room"></span>
      ${options.length > 1 ? `<select data-part="shot" aria-label="${esc(words.shown)}">${options.join('')}</select>` : ''}
      <input data-part="find" list="things" type="search" autocomplete="off" placeholder="${esc(words.find)}" aria-label="${esc(words.find)}"><datalist id="things" data-part="ids"></datalist>
      ${modes.includes(full ? 'inline' : 'fullscreen') ? `<button data-part="mode" type="button">${esc(full ? words.small : words.full)}</button>` : ''}
    </header>
    <div data-part="stage"><svg role="img" aria-label="${esc(words.map)}: ${esc(map!.title)}"></svg></div>
    <ul data-part="legend"></ul>
    <section data-part="about" aria-live="polite"></section>
    <section data-part="alerts"></section>`
  app.querySelector('select')?.addEventListener('change', (e) => {
    const [i, j] = (e.target as HTMLSelectElement).value.split(':')
    const p = i === '' ? undefined : places[Number(i)]
    shot = { ...(p ? { place: p.id } : {}), ...(p?.floors ? { floor: p.floors[Number(j)].id } : {}) }
    goTo()
  })
  const find = part<HTMLInputElement>('find')
  const found = () => {
    const wanted = find.value.trim().toLowerCase()
    const hit = map!.things.find((t) => t.id.toLowerCase() === wanted)
    if (!hit) return
    find.value = ''
    void pick(hit.id)
  }
  // Chosen from the list, or written out: Safari does not take the Enter key for a change.
  find.addEventListener('change', found)
  find.addEventListener('keydown', (e) => e.key === 'Enter' && found())
  app.querySelector('[data-part="mode"]')?.addEventListener('click', () => {
    host
      .ask<{ mode?: string }>('ui/request-display-mode', { mode: full ? 'inline' : 'fullscreen' })
      .then(({ mode }) => {
        host.context.displayMode = mode
        dress()
      })
      .catch(() => {})
  })
  resized.disconnect()
  resized.observe(part('stage'))
  paint()
}

/** Shows another place: what is known of it now, and at once the rest of it. */
function goTo() {
  paint()
  if (cut) void refreshNow()
}

/** Puts something in its part, where it is not there already, and leaves the keyboard where it was. */
function put(name: string, html: string) {
  const into = part(name)
  if (shownAs.get(into) === html) return
  shownAs.set(into, html)
  const at = into.contains(document.activeElement) ? document.activeElement!.getAttribute('data-thing') : undefined
  into.innerHTML = html
  if (at === undefined) return
  const again = [...into.querySelectorAll('button')].find((b) => b.getAttribute('data-thing') === at)
  ;(again ?? part('find')).focus()
}
const shownAs = new WeakMap<HTMLElement, string>()

const chip = (tone: string | null, text: string) => `<i class="swatch ${tone ?? 'none'}"></i>${esc(text)}`

function paint() {
  if (!map) return
  const { things, alerts, about, more } = map
  const select = app.querySelector('select')
  if (select) {
    const i = places.findIndex((p) => p.id === shot.place)
    const j = places[i]?.floors?.findIndex((f) => f.id === shot.floor) ?? -1
    select.value = i < 0 ? '' : j < 0 ? String(i) : `${i}:${j}`
  }
  const live = host.can.serverTools && !stale
  put('clock', `${live ? '' : `${esc(words.still)} `}${esc(map.clock)}${map.simulated ? ` <b title="${esc(words.demoNote)}">${esc(words.demo)}</b>` : ''}${stale ? ` <b class="warn">${esc(words.stale)}</b>` : ''}`)
  put('ids', things.map((t) => `<option value="${esc(t.id)}">${esc(map!.types[t.type] ?? t.type)}</option>`).join(''))

  const stage = part('stage')
  const width = Math.max(120, stage.clientWidth)
  const height = root.hasAttribute('data-fill') ? Math.max(160, stage.clientHeight) : Math.round(Math.min(480, Math.max(180, heightFor(map, { ...shot, width }))))
  const svg = stage.querySelector('svg')!
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('height', String(height))
  svg.innerHTML = draw(map, { ...shot, ...(picked === undefined ? {} : { picked }), width, height })

  const shown = shownIn(map, shot)
  const above = things.filter((t) => shot.place === undefined || t.place === shot.place).length - shown.length
  const unheard = shown.filter((t) => !t.known).length
  put('legend', [
    ...legendOf(shown).map(({ tone, state, count }) => `<li>${chip(tone, state)} ${count}</li>`),
    ...(unheard ? [`<li>${chip('unknown', words.silent)} ${unheard}</li>`] : []),
    ...(above ? [`<li>${above} ${esc(words.above)}</li>`] : []),
    ...(more ? [`<li>${more} ${esc(words.more)}</li>`] : []),
  ].join(''))

  const own = picked === undefined ? undefined : things.find((t) => t.id === picked)
  put('about', own
    ? `<h2>${esc(own.id)} <small>${esc(map.types[own.type] ?? own.type)}</small>${own.state === null ? '' : `<span class="state">${chip(own.tone, own.state)}</span>`}<button type="button" data-close aria-label="${esc(words.close)}">×</button></h2>
       ${about?.id === own.id ? `<dl>${about.readings.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.text ?? '–')}</dd></div>`).join('')}</dl>` : ''}`
    : '')

  const tones: Record<string, string> = { critical: 'red', warning: 'amber' }
  put('alerts', alerts.length
    ? `<h2>${esc(words.alerts)} <small>${alerts.length}</small></h2><ul>${alerts.slice(0, ROWS).map((a) => `<li><button type="button" data-thing="${esc(a.thing)}">${chip(tones[a.severity] ?? 'blue', a.text)}</button></li>`).join('')}</ul>`
    : '')
}

app.addEventListener('click', ({ target }) => {
  const at = target as Element
  const thing = at.closest('[data-thing]')
  if (thing) return void pick(thing.getAttribute('data-thing')!)
  if (at.closest('[data-close]')) return void pick(undefined)
  const place = at.closest('[data-place]')?.getAttribute('data-place')
  if (place && shot.place === undefined) {
    shot = { place }
    look()
    goTo()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && picked !== undefined) void pick(undefined)
})

let wide = 0
let high = 0
const resized = new ResizeObserver(([{ contentRect }]) => {
  // Its own drawing sets its height, but where it fills what it is given.
  const fill = root.hasAttribute('data-fill')
  if (contentRect.width === wide && (!fill || contentRect.height === high)) return
  ;[wide, high] = [contentRect.width, contentRect.height]
  paint()
})
let told = 0
new ResizeObserver(() => {
  const height = Math.ceil(app.getBoundingClientRect().height)
  if (height === told || root.hasAttribute('data-fill')) return
  told = height
  host.tell('ui/notifications/size-changed', { width: window.innerWidth, height })
}).observe(app)
new IntersectionObserver(([{ isIntersecting }]) => {
  onScreen = isIntersecting
  void refresh()
}).observe(app)

say(words.waiting)
declare const VERSION: string
host.start(VERSION).then(dress, () => say(`${words.failed} ui/initialize`))
