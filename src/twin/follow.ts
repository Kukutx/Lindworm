/** A message as it travels on a stream: its number goes up by one each time. */
export type Sequenced<M> = M & { seq: number }

/** A connection to a backend, whatever the transport and whatever it speaks of. */
export interface Feed<Snapshot extends { seq: number }, Message, Command> {
  snapshot(): Promise<Snapshot>
  /** Starts delivering messages; returns a function that stops. `onLink` reports connection changes. */
  subscribe(onMessage: (m: Sequenced<Message>) => void, onLink?: (up: boolean) => void): () => void
  /** Rejects only when the backend could not be reached. */
  send(command: Command): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'invalid_state' | 'invalid' | 'forbidden' | 'network' }>
}

/** What the state of a backend is written to. */
export interface Follower<Snapshot, Message> {
  /** Replaces everything. */
  snapshot(state: Snapshot): void
  message(m: Sequenced<Message>): void
  link(state: 'connecting' | 'live' | 'offline'): void
}

export interface Link {
  start(): void
  stop(): void
  /** Takes the backend's whole state again, after the view has been away. */
  resync(): void
  /** While held, nothing that arrives is written; let go, the whole state is taken again. */
  hold(on: boolean): void
}

/** Waits before asking again for a snapshot that failed while the stream stayed up: doubling from the first to the last. */
export const RESYNC_MS = { first: 1000, max: 30_000 }
/** Most stream messages held back while a snapshot loads. Past this the snapshot is asked for again. */
export const MAX_BACKLOG = 5000

/**
 * Follows a backend through a feed, resynchronising from a snapshot whenever
 * the link comes up.
 *
 * Each snapshot request is numbered, and only the answer to the latest one is
 * applied: an older snapshot that arrives late never overwrites a newer one,
 * and one that arrives after the link went down does not claim it is up. A
 * snapshot that fails is asked for again while the stream stays up.
 */
export function follow<Snapshot extends { seq: number }, Message>(feed: Pick<Feed<Snapshot, Message, never>, 'snapshot' | 'subscribe'>, to: Follower<Snapshot, Message>): Link {
  let up = false
  let held = false
  let synced = false
  let loading = false
  let seq = 0
  let generation = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let wait = RESYNC_MS.first
  let unsubscribe: (() => void) | undefined
  const backlog: Sequenced<Message>[] = []

  const receive = (m: Sequenced<Message>) => {
    if (!synced) {
      // Without a snapshot on its way, the next one will cover this message anyway.
      if (!loading) return
      backlog.push(m)
      // A snapshot this slow is out of date by the time it lands: ask again rather than hold everything.
      if (backlog.length > MAX_BACKLOG) sync()
      return
    }
    if (m.seq <= seq) return
    seq = m.seq
    to.message(m)
  }

  /** Forgets any snapshot on its way and any retry waiting. */
  const settle = () => {
    generation++
    clearTimeout(retry)
    retry = undefined
    synced = false
    loading = false
  }

  const sync = () => {
    settle()
    if (held) return
    const mine = generation
    loading = true
    // Whatever arrived before this snapshot was asked for is in it, or belongs to an earlier connection
    // (a backend that restarted numbers from the start again).
    backlog.length = 0
    // A snapshot that never came and one that came but could not be used (a backend that left out a
    // part) are the same failure: the view says it is offline and asks again later.
    const fail = (error: unknown) => {
      if (mine !== generation) return
      console.error('[waretrack] could not take the backend’s state; asking again', error)
      loading = false
      synced = false
      to.link('offline')
      retry = setTimeout(() => {
        if (mine === generation && up) sync()
      }, wait)
      wait = Math.min(wait * 2, RESYNC_MS.max)
    }
    feed
      .snapshot()
      .then((snapshot) => {
        if (mine !== generation) return
        to.snapshot(snapshot)
        seq = snapshot.seq
        loading = false
        synced = true
        wait = RESYNC_MS.first
        for (const m of backlog.splice(0)) receive(m)
        to.link('live')
      })
      .catch(fail)
  }

  return {
    start() {
      to.link('connecting')
      try {
        unsubscribe = feed.subscribe(receive, (isUp) => {
          up = isUp
          if (isUp) return sync()
          settle()
          to.link('offline')
        })
      } catch (error) {
        console.error('[waretrack] could not connect to the backend', error)
        to.link('offline')
      }
    },
    stop() {
      unsubscribe?.()
      unsubscribe = undefined
      up = false
      settle()
    },
    // Only while the stream is up: otherwise its coming back takes the snapshot.
    resync() {
      if (up) sync()
    },
    hold(on) {
      if (held === on) return
      held = on
      if (on) settle()
      else if (up) sync()
    },
  }
}
