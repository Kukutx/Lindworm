/**
 * A way out of the canvas for things the interface wants from the renderer:
 * a still of the scene, and how hard it is working.
 */
let grab: (() => string) | null = null

/** Called by the scene once the renderer exists. */
export function registerCapture(fn: (() => string) | null) {
  grab = fn
}

/** The scene as a PNG data URL, or null before the first frame. */
export const captureScene = () => grab?.() ?? null

/** Rolling renderer figures, updated every frame by the scene. */
export const perf = {
  /** Frames per second, smoothed. */
  fps: 0,
  /** Milliseconds per frame, smoothed. */
  ms: 0,
  calls: 0,
  triangles: 0,
  /** Milliseconds from navigation to the first rendered frame. */
  firstFrame: 0,
}

export function recordFrame(dt: number, calls: number, triangles: number) {
  if (!perf.firstFrame) perf.firstFrame = Math.round(performance.now())
  if (dt <= 0) return
  const k = perf.fps ? 0.08 : 1
  perf.ms += (dt * 1000 - perf.ms) * k
  perf.fps = 1000 / perf.ms
  perf.calls = calls
  perf.triangles = triangles
}
