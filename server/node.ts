import type { IncomingMessage, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { constants, createGzip, deflateRawSync, gzip } from 'node:zlib'
import type { Caller } from './api.ts'

/**
 * Puts a handler written to the web's standard (`Request` in, `Response` out) behind `node:http`, and does what is Node's
 * to do: passes back the pace of a slow reader, tells the handler when one has gone, and compresses.
 */
export type Handler = (request: Request, from: Caller) => Promise<Response | null>

/** Bytes of a request's body taken in before anyone reads them. */
const AHEAD = 64 * 1024

/** A request's body as a stream that is read no faster than it is asked for. */
function bodyOf(req: IncomingMessage): ReadableStream<Uint8Array> {
  let over = false
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        req.pause()
        req.on('data', (chunk: Buffer) => {
          if (over) return
          controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength))
          if ((controller.desiredSize ?? 0) <= 0) req.pause()
        })
        req.once('end', () => {
          if (!over) controller.close()
          over = true
        })
        const broken = () => {
          if (!over) controller.error(new Error('the request was cut off'))
          over = true
        }
        req.once('error', broken)
        req.once('close', broken)
      },
      pull: () => void req.resume(),
      cancel() {
        over = true
        req.pause()
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: AHEAD }),
  )
}

/** A request of `node:http` as the standard has it. Its address says nothing of the host: `Host` is among the headers. */
export function requestOf(req: IncomingMessage): Request {
  const headers = new Headers()
  for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1])
  const { method = 'GET', url = '/' } = req
  const path = url.startsWith('/') ? url : url.replace(/^[a-z]+:\/\/[^/?]*/i, '').replace(/^(?!\/)/, '/')
  const body = method === 'GET' || method === 'HEAD' ? undefined : bodyOf(req)
  return new Request(`http://localhost${path}`, { method, headers, body, ...(body ? { duplex: 'half' } : {}) } as RequestInit)
}

/* ---------------------------------------------------------------- */
/*  Compression                                                       */
/* ---------------------------------------------------------------- */
/** Below this a compressed answer is hardly smaller, and not worth the work. */
const WORTH = 1024
const TEXT = /^(text\/|application\/(json|javascript)|image\/svg)/
const gzipped = promisify(gzip)

/** What starts a gzip stream: no name, no time. */
const GZIP = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff])
/**
 * One piece of an event stream, compressed by itself and ended on a whole byte, so that whatever pieces follow one
 * another are one gzip stream. Every reader is sent the same piece, so it is compressed once, however many they are.
 */
const pieces = new WeakMap<Uint8Array, Uint8Array>()
function piece(chunk: Uint8Array) {
  let small = pieces.get(chunk)
  // At level 1: a stream of figures comes to a tenth or so either way, and has to be ready four times a second.
  if (!small) pieces.set(chunk, (small = deflateRawSync(chunk, { level: 1, finishFlush: constants.Z_SYNC_FLUSH })))
  return small
}

const takesGzip = (req: IncomingMessage) => /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(String(req.headers['accept-encoding'] ?? ''))

/** Writes, and waits where the other side is slower; false once it is gone. */
async function put(res: ServerResponse, chunk: Uint8Array): Promise<boolean> {
  if (res.destroyed || res.writableEnded) return false
  if (res.write(chunk)) return true
  await new Promise<void>((resolve) => {
    const on = () => {
      res.off('drain', on)
      res.off('close', on)
      resolve()
    }
    res.once('drain', on)
    res.once('close', on)
  })
  return !res.destroyed
}

/** Sends a response the handler gave. */
async function send(req: IncomingMessage, res: ServerResponse, answer: Response) {
  const { headers, body, status } = answer
  const type = headers.get('content-type') ?? ''
  const live = type.startsWith('text/event-stream')
  let small = !!body && status === 200 && TEXT.test(type) && !headers.has('content-encoding')
  if (small) headers.append('Vary', 'Accept-Encoding')
  small &&= takesGzip(req)
  // A body left unread is not read to the end for the sake of the connection.
  if (headers.get('connection') === 'close') res.once('finish', () => void (req.readableEnded || req.destroy()))

  const head = () => {
    if (small) headers.set('Content-Encoding', 'gzip')
    // `Vary` may be there twice, and is one list.
    res.writeHead(status, Object.fromEntries(headers))
  }
  if (!body) {
    head()
    return void res.end()
  }
  const reader = body.getReader()
  const gone = () => void reader.cancel().catch(() => {})
  res.once('close', gone)
  try {
    if (live) {
      head()
      if (small) await put(res, GZIP)
      for (;;) {
        const { done, value } = await reader.read()
        if (done || !(await put(res, small ? piece(value) : value))) break
      }
      return void res.end()
    }
    // The whole of a short answer is there at once.
    const first = await reader.read()
    const second = first.done ? first : await reader.read()
    if (second.done) {
      const whole = first.value ?? new Uint8Array()
      small &&= whole.byteLength >= WORTH
      const out = small ? await gzipped(whole, { level: 5 }) : whole
      headers.set('Content-Length', String(out.byteLength))
      head()
      return void res.end(out)
    }
    head()
    const parts = (async function* () {
      yield first.value!
      let part: typeof second | Awaited<ReturnType<typeof reader.read>> = second
      for (; !part.done; part = await reader.read()) yield part.value
    })()
    if (small) await pipeline(parts, createGzip({ level: 5 }), res)
    else await pipeline(parts, res)
  } finally {
    res.off('close', gone)
  }
}
/** Answers a request of `node:http`; false, with nothing sent, where the handler has no answer. */
export async function respond(req: IncomingMessage, res: ServerResponse, handler: Handler): Promise<boolean> {
  try {
    const answer = await handler(requestOf(req), { address: req.socket?.remoteAddress })
    if (!answer) return false
    await send(req, res, answer)
  } catch (error) {
    // A method the standard has no word for, or a reader who left halfway through.
    if (res.headersSent) res.destroy()
    else {
      console.error('[waretrack] a request failed', error)
      res.writeHead(400, { 'Content-Type': 'text/plain', Connection: 'close' }).end('Bad request')
    }
  }
  return true
}

/** For `createServer`. */
export const listener = (handler: Handler) => (req: IncomingMessage, res: ServerResponse) => void respond(req, res, handler)
