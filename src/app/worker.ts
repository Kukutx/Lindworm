/**
 * Questions that take a while, worked out by a worker, so that the page goes on drawing. Each gets a worker of its own;
 * a new one makes the one under way pointless, and its worker is stopped where it is.
 */
export type Answered<A> = { answer: A } | { error: string }

/** The page's side: asks, and gives the answer to the last question. One asked over is refused. */
export function lastAsked<Q, A>(make: () => Worker): (question: Q) => Promise<A> {
  let drop: (() => void) | null = null
  return (question) =>
    new Promise<A>((resolve, reject) => {
      drop?.()
      const worker = make()
      const end = () => {
        worker.terminate()
        if (drop === mine) drop = null
      }
      const mine = (drop = () => {
        end()
        reject(new Error('another question was asked meanwhile'))
      })
      worker.onmessage = ({ data }: MessageEvent<Answered<A>>) => {
        end()
        if ('error' in data) reject(new Error(data.error))
        else resolve(data.answer)
      }
      worker.onerror = (e) => {
        end()
        reject(new Error(e.message || 'the worker could not start'))
      }
      worker.postMessage(question)
    })
}

/** The worker's side: what it does with a question. */
export function answerWith<Q, A>(work: (question: Q) => A) {
  const scope = globalThis as unknown as { onmessage: (e: MessageEvent<Q>) => void; postMessage(message: Answered<A>): void }
  scope.onmessage = ({ data }) => {
    try {
      scope.postMessage({ answer: work(data) })
    } catch (error) {
      scope.postMessage({ error: String(error) })
    }
  }
}
