import { perf } from '../../scene/capture'
import { useTick } from '../../store/useStore'
import { cx } from './cx'

/** Frame-rate readout, shown with `?stats`: how the scene is running on this machine. */
export function PerfStats() {
  useTick()
  const fps = Math.round(perf.fps)
  return (
    <div className="card tnum pointer-events-none absolute top-[76px] left-1/2 z-20 flex h-[26px] -translate-x-1/2 items-center gap-[10px] !rounded-[9px] px-[10px] text-[10.5px] text-ink-2">
      <span>
        <b className={cx('text-[12px]', fps >= 55 ? 'text-ok-ink' : fps >= 30 ? 'text-warn-ink' : 'text-bad-ink')}>{fps}</b> fps
      </span>
      <span>{perf.ms.toFixed(1)} ms</span>
      <span>{perf.calls} draws</span>
      <span>{(perf.triangles / 1000).toFixed(0)}k tris</span>
    </div>
  )
}
