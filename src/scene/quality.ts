/**
 * How much the renderer spends per frame, and the rule that adjusts it.
 *
 * Measured on integrated graphics, a frame of the yard is dominated by the
 * GPU, not by JavaScript: the shadow pass is more than half of it and the rest
 * scales with the number of pixels. So those are the two dials. `high` is the
 * look the scene was designed for; `medium` halves the shadow map and trims
 * the resolution; `low` drops shadows and renders one pixel per CSS pixel.
 */
export type Quality = 'high' | 'medium' | 'low'
/** `auto` lets the governor choose; anything else pins the tier. */
export type QualityMode = Quality | 'auto'

export interface Tier {
  /** Upper limit on the device pixel ratio. */
  dpr: number
  /** Side of the shadow map in texels; 0 turns shadows off. */
  shadowMap: number
}

export const TIERS: Record<Quality, Tier> = {
  high: { dpr: 1.75, shadowMap: 4096 },
  medium: { dpr: 1.25, shadowMap: 2048 },
  low: { dpr: 1, shadowMap: 0 },
}

const ORDER: Quality[] = ['low', 'medium', 'high']

/**
 * The canvas's pixel-ratio range for a tier, as `[min, max]`. The renderer
 * applies the canvas's `dpr` setting again every time the canvas renders, so
 * the cap has to be that setting: one set once from the side is undone by
 * the next unrelated render (a theme change, stepping inside).
 */
export const dprRange = (quality: Quality): [number, number] => [1, TIERS[quality].dpr]

/**
 * Whether the canvas is on screen, from one IntersectionObserver callback. A
 * callback can carry several changes for the element, oldest first, so the
 * last one is the state now.
 */
export const onScreenNow = (entries: readonly { isIntersecting: boolean }[]) => entries[entries.length - 1]?.isIntersecting ?? true

/** Thresholds, in one place so they can be read and tuned. */
export const GOVERNOR = {
  /** Frames per second below which a second counts as slow, and above which as comfortable, on a display of 60 Hz or more. On a slower one both scale down with it. */
  slowFps: 42,
  fastFps: 57,
  /** Slow seconds in a row before stepping down. */
  slowSeconds: 3,
  /** Comfortable seconds in a row before trying a step up, to begin with. */
  patience: 10,
  /** Seconds after any change during which nothing is judged: shaders recompile and frames hitch. */
  settle: 4,
  /** A step up that has to be undone within this many seconds was a mistake; wait much longer before the next. */
  regret: 20,
  maxPatience: 600,
}

/**
 * Watches frame times and moves between tiers so the view holds a usable
 * frame rate on whatever it is running on. It steps down quickly when frames
 * are slow, and up cautiously: a step up that does not hold makes it wait
 * three times as long before trying again, so it settles instead of flapping.
 *
 * It only looks at numbers it is given, so it can be tested without a GPU.
 */
export class Governor {
  quality: Quality
  private ceiling: Quality
  private frames = 0
  private elapsed = 0
  private slow = 0
  private fast = 0
  private settle = GOVERNOR.settle
  private patience = GOVERNOR.patience
  private sinceRaise = Infinity

  private slowFps: number
  private fastFps: number

  /**
   * `ceiling` is the best tier it may use: a device or a deployment can cap it.
   * `refreshHz` is what the display can show at all: on a 30 Hz panel 30 frames
   * a second is perfect, not slow, and nothing will ever reach 57.
   */
  constructor(start: Quality = 'high', ceiling: Quality = 'high', refreshHz = 60) {
    this.ceiling = ceiling
    this.quality = ORDER.indexOf(start) > ORDER.indexOf(ceiling) ? ceiling : start
    const hz = Number.isFinite(refreshHz) && refreshHz > 0 ? refreshHz : 60
    this.slowFps = Math.min(GOVERNOR.slowFps, hz * 0.7)
    this.fastFps = Math.min(GOVERNOR.fastFps, hz * 0.95)
  }

  /** Feed it every frame's duration in seconds. Returns the new tier when it changes, otherwise null. */
  frame(dt: number): Quality | null {
    // A pause (hidden tab, breakpoint, a long task) says nothing about rendering speed.
    if (!(dt > 0) || dt > 0.25) {
      this.frames = this.elapsed = 0
      return null
    }
    this.frames++
    this.elapsed += dt
    if (this.elapsed < 1) return null

    const fps = this.frames / this.elapsed
    const seconds = this.elapsed
    this.frames = this.elapsed = 0
    this.sinceRaise += seconds
    if (this.settle > 0) {
      this.settle -= seconds
      return null
    }

    this.slow = fps < this.slowFps ? this.slow + 1 : 0
    this.fast = fps > this.fastFps ? this.fast + 1 : 0
    const at = ORDER.indexOf(this.quality)

    if (this.slow >= GOVERNOR.slowSeconds && at > 0) {
      if (this.sinceRaise < GOVERNOR.regret) this.patience = Math.min(GOVERNOR.maxPatience, this.patience * 3)
      return this.move(ORDER[at - 1])
    }
    if (this.fast >= this.patience && at < ORDER.indexOf(this.ceiling)) {
      this.sinceRaise = 0
      return this.move(ORDER[at + 1])
    }
    return null
  }

  private move(to: Quality): Quality {
    this.quality = to
    this.slow = this.fast = 0
    this.settle = GOVERNOR.settle
    return to
  }
}

export const isQualityMode = (value: unknown): value is QualityMode => value === 'auto' || value === 'high' || value === 'medium' || value === 'low'

/**
 * How often the display refreshes, measured from the browser's own frame
 * callbacks before anything heavy is drawn. Resolves with 60 where it cannot
 * be measured (a hidden tab, or no answer within the time allowed).
 */
export function measureRefreshRate(frames = 14, timeoutMs = 450): Promise<number> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') return resolve(60)
    const stamps: number[] = []
    const giveUp = setTimeout(() => resolve(60), timeoutMs)
    const tick = (now: number) => {
      stamps.push(now)
      if (stamps.length <= frames) return void requestAnimationFrame(tick)
      clearTimeout(giveUp)
      const gaps = stamps.slice(1).map((t, i) => t - stamps[i]).sort((a, b) => a - b)
      // The median gap: one dropped frame at start-up must not halve the answer.
      const hz = 1000 / gaps[Math.floor(gaps.length / 2)]
      resolve(hz > 20 && hz < 400 ? hz : 60)
    }
    requestAnimationFrame(tick)
  })
}

/** What `measureRefreshRate` found, once it has run. The governor reads this. */
export const display = { refreshHz: 60 }
