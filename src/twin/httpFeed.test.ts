import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECONNECT_MS, REQUEST_TIMEOUT_MS, httpFeed } from './httpFeed'

/** Just enough of the browser's EventSource to play the server's part by hand. */
class FakeStream {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static made: FakeStream[] = []
  static refuse = false
  readyState = FakeStream.CONNECTING
  closed = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  readonly url: string
  constructor(url: string) {
    if (FakeStream.refuse) throw new SyntaxError('invalid URL')
    this.url = url
    FakeStream.made.push(this)
  }
  open() {
    this.readyState = FakeStream.OPEN
    this.onopen?.()
  }
  /** The browser's own retry after a dropped connection: it stays CONNECTING. */
  drop() {
    this.readyState = FakeStream.CONNECTING
    this.onerror?.()
  }
  /** An error answer (or a wrong content type): the browser closes the stream for good. */
  fail() {
    this.readyState = FakeStream.CLOSED
    this.onerror?.()
  }
  close() {
    this.closed = true
    this.readyState = FakeStream.CLOSED
  }
}

const latest = () => FakeStream.made[FakeStream.made.length - 1]

describe('HTTP feed', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeStream.made = []
    FakeStream.refuse = false
    vi.stubGlobal('EventSource', FakeStream)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('opens the stream again after the server answered it with an error, waiting longer each time', async () => {
    const links: boolean[] = []
    const stop = httpFeed('/api/v1').subscribe(() => {}, (up) => links.push(up))
    expect(FakeStream.made).toHaveLength(1)
    latest().open()

    latest().fail()
    expect(links).toEqual([true, false])
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first - 1)
    expect(FakeStream.made).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first * 0.25 + 1)
    expect(FakeStream.made).toHaveLength(2)

    latest().fail()
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first * 2 - 1)
    expect(FakeStream.made).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first * 2 * 0.25 + 1)
    expect(FakeStream.made).toHaveLength(3)

    // Once it is up again the wait starts from the beginning.
    latest().open()
    latest().fail()
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first * 1.25 + 1)
    expect(FakeStream.made).toHaveLength(4)
    expect(links.at(-1)).toBe(false)
    stop()
  })

  it('leaves a dropped connection to the browser, which reconnects by itself', async () => {
    const stop = httpFeed('/api/v1').subscribe(() => {})
    latest().open()
    latest().drop()
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.max * 2)
    expect(FakeStream.made).toHaveLength(1)
    expect(latest().closed).toBe(false)
    stop()
    expect(latest().closed).toBe(true)
  })

  it('stops trying once unsubscribed', async () => {
    const stop = httpFeed('/api/v1').subscribe(() => {})
    latest().fail()
    stop()
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.max * 2)
    expect(FakeStream.made).toHaveLength(1)
  })

  it('reports a stream it cannot even open as down, and keeps trying', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    FakeStream.refuse = true
    const links: boolean[] = []
    const stop = httpFeed('http://[bad').subscribe(() => {}, (up) => links.push(up))
    expect(links).toEqual([false])
    FakeStream.refuse = false
    await vi.advanceTimersByTimeAsync(RECONNECT_MS.first * 1.25 + 1)
    expect(FakeStream.made).toHaveLength(1)
    stop()
    errors.mockRestore()
  })

  it('gives up on a snapshot or a command that takes too long', async () => {
    const hang = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))),
    )
    vi.stubGlobal('fetch', hang)
    const feed = httpFeed('/api/v1')
    const snapshot = feed.snapshot().then(
      () => 'answered',
      () => 'gave up',
    )
    const sent = feed.send({ type: 'dock.setClosed', dockId: 'WH-01:Bay 1', closed: true }).then(
      () => 'answered',
      () => 'gave up',
    )
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
    expect(hang).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(await snapshot).toBe('gave up')
    expect(await sent).toBe('gave up')
  })

  it('passes on a rejection the backend answered, and treats any other status as a broken link', async () => {
    const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
    const feed = httpFeed('/api/v1')
    answer(409, { ok: false, reason: 'invalid_state' })
    await expect(feed.send({ type: 'truck.departNow', truckId: 'TRK-1' })).resolves.toEqual({ ok: false, reason: 'invalid_state' })
    // The reference server's own limits are answers too, not a lost link.
    for (const status of [413, 415]) {
      answer(status, { ok: false, reason: 'invalid' })
      await expect(feed.send({ type: 'truck.departNow', truckId: 'TRK-1' })).resolves.toEqual({ ok: false, reason: 'invalid' })
    }
    answer(502, { error: 'bad gateway' })
    await expect(feed.send({ type: 'truck.departNow', truckId: 'TRK-1' })).rejects.toThrow('502')
    answer(503, {})
    await expect(feed.snapshot()).rejects.toThrow('503')
  })
})
