// Computer players: thinking in a worker, or a short pause for games that need no thinking.
import type { Level } from '../lib/settings'

const stopped = () => new DOMException('Bot request aborted', 'AbortError')

export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(stopped())
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(stopped())), { once: true })
  })
}

type Reply<A> = { id: number; action?: A; error?: string }

/** Main-thread side. The worker starts on the first move and is replaced if it crashes. */
export function workerBot<V, A>(make: () => Worker) {
  let worker: Worker | null = null
  let nextId = 1
  const waiting = new Map<number, { resolve: (a: A) => void; reject: (e: Error) => void }>()
  const start = () => {
    const w = make()
    w.onmessage = (e: MessageEvent<Reply<A>>) => {
      const p = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (e.data.action) p?.resolve(e.data.action)
      else p?.reject(new Error(e.data.error ?? 'No move'))
    }
    w.onerror = () => {
      for (const p of waiting.values()) p.reject(new Error('Bot worker failed'))
      waiting.clear()
      w.terminate()
      worker = null
    }
    return w
  }
  return async (view: V, level: Level, signal: AbortSignal, minMs = 650): Promise<A> => {
    const [action] = await Promise.all([
      new Promise<A>((resolve, reject) => {
        const id = nextId++
        waiting.set(id, { resolve, reject })
        signal.addEventListener('abort', () => (waiting.delete(id), reject(stopped())), { once: true })
        worker ??= start()
        worker.postMessage({ id, view, level })
      }),
      pause(minMs, signal),
    ])
    return action
  }
}

/** Worker side. */
export function serveBot<V, A>(choose: (view: V, level: Level) => A | Promise<A>) {
  const ctx = self as unknown as { onmessage: (e: MessageEvent<{ id: number; view: V; level: Level }>) => void; postMessage: (r: Reply<A>) => void }
  ctx.onmessage = async (e) => {
    const { id, view, level } = e.data
    try {
      ctx.postMessage({ id, action: await choose(view, level) })
    } catch (err) {
      ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
    }
  }
}
