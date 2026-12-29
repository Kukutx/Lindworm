import { afterEach, describe, expect, it, vi } from 'vitest'
import { answerWith, lastAsked } from './worker'

/** A worker that answers when told to. */
class FakeWorker {
  static all: FakeWorker[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: ((e: { message: string }) => void) | null = null
  asked: unknown
  stopped = false
  constructor() {
    FakeWorker.all.push(this)
  }
  postMessage(question: unknown) {
    this.asked = question
  }
  terminate() {
    this.stopped = true
  }
}
const make = () => new FakeWorker() as unknown as Worker
afterEach(() => void (FakeWorker.all = []))

describe('a question to a worker', () => {
  it('is answered, and its worker stopped', async () => {
    const answer = lastAsked<number, string>(make)(7)
    const [worker] = FakeWorker.all
    expect(worker.asked).toBe(7)
    worker.onmessage!({ data: { answer: 'seven' } })
    await expect(answer).resolves.toBe('seven')
    expect(worker.stopped).toBe(true)
  })

  it('gives way to the next one, whose answer still comes', async () => {
    const ask = lastAsked<number, string>(make)
    const first = ask(1)
    const second = ask(2)
    await expect(first).rejects.toThrow('another question')
    const [one, two] = FakeWorker.all
    expect([one.stopped, two.stopped]).toEqual([true, false])
    two.onmessage!({ data: { answer: 'two' } })
    await expect(second).resolves.toBe('two')
  })

  it('that fails, in the working or in the starting, says why', async () => {
    const ask = lastAsked<number, string>(make)
    const one = ask(1)
    FakeWorker.all[0].onmessage!({ data: { error: 'no such thing' } })
    await expect(one).rejects.toThrow('no such thing')
    const two = ask(2)
    FakeWorker.all[1].onerror!({ message: '' })
    await expect(two).rejects.toThrow('could not start')
  })

  it('is worked out on the other side, and an error there is an answer too', () => {
    const said: unknown[] = []
    vi.stubGlobal('postMessage', (m: unknown) => said.push(m))
    answerWith((n: number) => {
      if (n < 0) throw new Error('below nothing')
      return n * 2
    })
    const { onmessage } = globalThis as unknown as { onmessage: (e: { data: number }) => void }
    onmessage({ data: 4 })
    onmessage({ data: -1 })
    expect(said).toEqual([{ answer: 8 }, { error: 'Error: below nothing' }])
    vi.unstubAllGlobals()
    delete (globalThis as { onmessage?: unknown }).onmessage
  })
})
