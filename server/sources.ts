import type { Mapping } from '../src/twin/mapping'

/**
 * Where a gateway's reports come from. Each kind of source speaks one protocol and nothing else: it hands on messages as
 * they come, and says when it is connected and when it is not; a mapping reads them, and the gateway does the rest. A
 * kind that is not here is added without touching any of it (`GatewayOptions.sources`, `--plugin`).
 */
export interface Source {
  start(on: SourceEvents): void
  stop(): void | Promise<void>
  /** Asks once, now, where it is one that asks. */
  ask?(): Promise<void>
}
export interface SourceEvents {
  /** A message, as JSON would have it. */
  message(message: unknown): void
  up(): void
  down(why: string): void
}

/** The settings of one source: what every kind has, and what its own asks for. */
export interface Connector {
  /** What it speaks: `http` unless said. */
  kind?: string
  name?: string
  url: string
  /** `$NAME` in a value is read from the environment, so that a key is never in the file. */
  headers?: Record<string, string>
  mapping: Mapping
  [setting: string]: unknown
}

export interface SourceKind {
  /** The settings it has beside those of every kind. */
  settings: readonly string[]
  /** What is wrong with them, each with the setting it is about; `url` too, whose form is the kind's own. */
  problems(connector: Connector): string[]
  open(connector: Connector, tools: SourceTools): Source
}
export interface SourceTools {
  /** Puts the environment's values in place of `$NAME`; throws where one is missing. */
  fill(values: Record<string, string> | undefined): Record<string, string>
}

/** How long an API may take to answer, in ms. */
export const PATIENCE_MS = 15_000
/** Waits before connecting again: doubling from the first to the last. */
const AGAIN_MS = { first: 1000, max: 60_000 }

const protocolOf = (url: unknown) => (typeof url === 'string' ? (URL.parse(url)?.protocol ?? '') : '')
const problem = (bad: boolean, what: string) => (bad ? [what] : [])
/** A message that is text, as what it says: JSON, or else the text itself. */
export function readText(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** Asks an API every so often. */
const http: SourceKind = {
  settings: ['every'],
  problems: ({ url, every }) => [
    ...problem(!/^https?:$/.test(protocolOf(url)), 'url: expected an http or https address'),
    ...problem(every !== undefined && !(typeof every === 'number' && every >= 1), 'every: expected seconds, at least 1'),
  ],
  open({ url, every, headers }, { fill }) {
    const sent = fill(headers)
    let timer: ReturnType<typeof setInterval> | undefined
    let busy = false
    let on: SourceEvents | undefined
    const ask = async () => {
      // An API slower than its turn comes round is not asked twice at once.
      if (busy || !on) return
      busy = true
      try {
        // A redirect is never followed: the key would go along to wherever it leads.
        const res = await fetch(url, { headers: { Accept: 'application/json', ...sent }, redirect: 'manual', signal: AbortSignal.timeout(PATIENCE_MS) })
        if (!res.ok) throw new Error(`it answered ${res.status}`)
        const message = await res.json()
        on.up()
        on.message(message)
      } catch (error) {
        on.down((error as Error).message)
      } finally {
        busy = false
      }
    }
    return {
      start(events) {
        on = events
        void ask()
        timer = setInterval(() => void ask(), ((every as number | undefined) ?? 10) * 1000)
        ;(timer as { unref?: () => void }).unref?.()
      },
      stop: () => clearInterval(timer),
      ask,
    }
  },
}

/** Listens to a system that sends messages over a WebSocket, once it has said what it wants to hear (`hello`). */
const websocket: SourceKind = {
  settings: ['hello'],
  problems: ({ url, headers }) => [
    ...problem(!/^wss?:$/.test(protocolOf(url)), 'url: expected a ws or wss address'),
    // The standard's WebSocket sends none.
    ...problem(headers !== undefined, 'headers: a WebSocket has none; say who you are in "hello"'),
  ],
  open({ url, hello }, { fill }) {
    // Filled in before it is made JSON of: a key may have a quote in it.
    const filled = (value: unknown): unknown =>
      typeof value === 'string' ? fill({ hello: value }).hello : Array.isArray(value) ? value.map(filled) : typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, filled(v)])) : value
    const first = hello === undefined ? [] : [hello].flat().map(filled).map((line) => (typeof line === 'string' ? line : JSON.stringify(line)))
    let socket: WebSocket | undefined
    let again: ReturnType<typeof setTimeout> | undefined
    let wait = AGAIN_MS.first
    let stopped = false
    const connect = (on: SourceEvents) => {
      socket = new WebSocket(url)
      socket.binaryType = 'arraybuffer'
      socket.onopen = () => {
        wait = AGAIN_MS.first
        for (const line of first) socket!.send(line)
        on.up()
      }
      socket.onmessage = ({ data }) => on.message(readText(typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer)))
      socket.onclose = ({ code, reason }) => {
        if (stopped) return
        on.down(`the connection closed (${code}${reason ? `, ${reason}` : ''})`)
        again = setTimeout(() => connect(on), wait)
        wait = Math.min(wait * 2, AGAIN_MS.max)
      }
      // What follows an error is a close, which says more.
      socket.onerror = () => {}
    }
    return {
      start: connect,
      stop() {
        stopped = true
        clearTimeout(again)
        socket?.close()
      },
    }
  },
}

/**
 * Listens to topics of an MQTT broker, which most plant gateways can publish to (Sparkplug's own binary payload aside).
 * Where a message is an object, its topic is added to it; anything else is its `value`. `$topic.2` in a mapping is the
 * topic's third level.
 */
const mqtt: SourceKind = {
  settings: ['topics', 'username', 'password', 'clientId', 'qos'],
  problems: ({ url, topics, headers, qos }) => [
    ...problem(!/^(mqtts?|wss?):$/.test(protocolOf(url)), 'url: expected an address such as mqtts://broker.example:8883'),
    ...problem(!(Array.isArray(topics) && topics.length && topics.every((t) => typeof t === 'string' && t)), 'topics: expected a list of topics, such as "plant/+/state"'),
    ...problem(qos !== undefined && ![0, 1, 2].includes(qos as number), 'qos: expected 0, 1 or 2'),
    ...problem(headers !== undefined, 'headers: MQTT has none; use "username" and "password"'),
  ],
  open({ url, topics, username, password, clientId, qos = 0 }, { fill }) {
    const known = fill(Object.fromEntries(Object.entries({ username, password, clientId }).filter(([, v]) => v !== undefined)) as Record<string, string>)
    let client: import('mqtt').MqttClient | undefined
    let stopped = false
    return {
      start(on) {
        // Loaded only by a gateway that has one.
        void import('mqtt').then(
          ({ connect }) => {
            if (stopped) return
            client = connect(url, { ...known, reconnectPeriod: 5000, connectTimeout: PATIENCE_MS })
            let why = ''
            client.on('connect', () => {
              why = ''
              // Said to be there only once the broker has agreed to send them: it may refuse a topic.
              client!.subscribe(topics as string[], { qos: qos as 0 | 1 | 2 }, (error, granted) => {
                const refused = granted?.filter((g) => Number(g.qos) >= 128).map((g) => g.topic) ?? []
                if (error || refused.length) on.down(error ? error.message : `the broker refused ${refused.join(', ')}`)
                else on.up()
              })
            })
            client.on('error', (error) => (why = error.message))
            client.on('close', () => void (stopped || on.down(why || 'the connection closed')))
            client.on('message', (topic, payload) => {
              const said = readText(new TextDecoder().decode(payload))
              const levels = topic.split('/')
              on.message(typeof said === 'object' && said !== null && !Array.isArray(said) ? { ...said, $topic: levels } : { value: said, $topic: levels })
            })
          },
          (error: Error) => on.down(error.message),
        )
      },
      async stop() {
        stopped = true
        await client?.endAsync(true)
      },
    }
  },
}

/** The kinds that come with it. */
export const SOURCES: Readonly<Record<string, SourceKind>> = { http, websocket, mqtt }
