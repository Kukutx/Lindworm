/**
 * How fast something moves and which way, worked out from where it was reported: most systems that follow things say
 * where one is and nothing more. A position is never quite right, so a way shorter than its error is none.
 */

/** Metres a position may be off, where the report does not say (`PoseReport.within`). */
const ERROR = 0.3
/** Seconds a way has to take to tell a speed by: over less, the error is most of it. */
const LEAST_S = 1
/** What goes slower than this many metres a second is taken to stand; and it takes this long at least to tell. */
const STANDS = { slower: 0.25, after: 3 }
/** Seconds without a word, or this many times as long as words were apart, after which a thing is no longer taken to move. */
const QUIET = { least: 10, times: 3 }

interface Track {
  /** Where the way that is measured began, and when, in ms. */
  x: number
  z: number
  t: number
  /** When it was last heard of, by the clock here, and how long after the time before. */
  heard: number
  every: number
}

/** Metres a minute, and the way it goes in degrees, where it does. */
export interface Motion {
  pace: number
  heading?: number
}

export class Motions {
  private readonly tracks = new Map<string, Track>()

  clear() {
    this.tracks.clear()
  }
  forget(id: string) {
    this.tracks.delete(id)
  }

  /**
   * What a position, measured at `t` and heard of at `now`, tells of how a thing moves; null where it tells nothing yet,
   * and it goes on as it did.
   */
  take(id: string, { x, z, within = ERROR }: { x: number; z: number; within?: number }, t: number, now: number): Motion | null {
    const track = this.tracks.get(id)
    if (!track) {
      this.tracks.set(id, { x, z, t, heard: now, every: 0 })
      return null
    }
    track.every = now - track.heard
    track.heard = now
    const [dx, dz, seconds] = [x - track.x, z - track.z, (t - track.t) / 1000]
    const way = Math.hypot(dx, dz)
    if (way > within ? seconds < LEAST_S : seconds < Math.max(STANDS.after, within / STANDS.slower)) return null
    Object.assign(track, { x, z, t })
    return way > within ? { pace: (way / seconds) * 60, heading: (Math.atan2(dx, dz) * 180) / Math.PI } : { pace: 0 }
  }

  /** Whether nothing has been heard of a thing for so long that it can no longer be said to move. */
  quiet(id: string, now: number) {
    const track = this.tracks.get(id)
    return !track || now - track.heard > Math.max(QUIET.least * 1000, track.every * QUIET.times)
  }
}
