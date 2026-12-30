import { createServer, type AddressInfo, type Socket } from 'node:net'

/** A small MQTT broker for the tests: it keeps what is to be kept, answers what has to be answered, and says what it was told. */
export async function testBroker() {
  // The client as well, though it is not used here: loading it takes longer than a test waits, on a machine with other work.
  const [{ generate, parser }] = await Promise.all([import('mqtt-packet'), import('mqtt')])
  const clients = new Map<Socket, Set<string>>()
  const kept = new Map<string, string>()
  const asked: { username?: string; password?: string; topics: string[] } = { topics: [] }
  const told: { topic: string; payload: string; qos: number; retain: boolean }[] = []
  const quiet = { on: false }
  const fits = (pattern: string, topic: string) => new RegExp(`^${pattern.replace(/[$^.|()[\]{}\\]/g, '\\$&').replace(/\+/g, '[^/]+').replace(/#$/, '.*')}$`).test(topic)
  const send = (socket: Socket, topic: string, payload: string, retain: boolean) => void socket.write(generate({ cmd: 'publish', topic, payload, qos: 0, dup: false, retain }))
  const server = createServer((socket) => {
    const reader = parser()
    const topics = new Set<string>()
    reader.on('packet', (p) => {
      switch (p.cmd) {
        case 'connect':
          Object.assign(asked, { username: p.username, password: p.password?.toString() })
          clients.set(socket, topics)
          return void socket.write(generate({ cmd: 'connack', returnCode: 0, sessionPresent: false }))
        case 'subscribe': {
          const more = p.subscriptions.map((s) => s.topic)
          for (const topic of more) topics.add(topic)
          asked.topics = [...topics]
          socket.write(generate({ cmd: 'suback', messageId: p.messageId, granted: p.subscriptions.map((s) => s.qos) }))
          for (const [topic, payload] of kept) if (more.some((pattern) => fits(pattern, topic))) send(socket, topic, payload, true)
          return
        }
        case 'unsubscribe':
          for (const topic of p.unsubscriptions) topics.delete(topic)
          asked.topics = [...topics]
          return void socket.write(generate({ cmd: 'unsuback', messageId: p.messageId, granted: [] }))
        case 'publish':
          if (quiet.on) return
          told.push({ topic: p.topic, payload: p.payload.toString(), qos: p.qos, retain: p.retain })
          if (p.qos === 1) socket.write(generate({ cmd: 'puback', messageId: p.messageId }))
      }
    })
    socket.on('data', (data) => void reader.parse(data as Buffer))
    socket.on('close', () => clients.delete(socket))
    socket.on('error', () => {})
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return {
    url: `mqtt://127.0.0.1:${(server.address() as AddressInfo).port}`,
    asked,
    /** What was published to it. */
    told,
    /** While on, nothing published to it is answered. */
    quiet,
    say(topic: string, payload: string, keep = false) {
      if (keep) kept.set(topic, payload)
      for (const [socket, topics] of clients) if ([...topics].some((pattern) => fits(pattern, topic))) send(socket, topic, payload, false)
    },
    drop() {
      for (const socket of clients.keys()) socket.destroy()
    },
    close() {
      for (const socket of clients.keys()) socket.destroy()
      server.close()
    },
  }
}
