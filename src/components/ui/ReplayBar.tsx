import { motion } from 'framer-motion'
import { DatabaseBackup, Download, FolderOpen, History, Pause, Play, X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { besideSideCss, sideStripRight } from '../../app/layout'
import { useMakeWay, usePhone, useSideSheet } from '../../hooks/usePhone'
import { useRoomAbove } from '../../hooks/useRoomAbove'
import { t } from '../../i18n'
import { fmtTime } from '../../i18n/format'
import { openHistory, openRecording, recordingFile, seek, stopReplay } from '../../store/replay'
import { useLang, useStore, type SimSpeed } from '../../store/useStore'
import { domain } from '../../domain'
import { cx } from './cx'

const RATES: SimSpeed[] = [1, 2, 4]
const MARK: Record<string, string> = { green: 'bg-ok', blue: 'bg-brand', amber: 'bg-warn', red: 'bg-bad' }

const complain = (wrong: string | null) => void (wrong && useStore.getState().toast(wrong, 'amber'))

function save() {
  const url = URL.createObjectURL(new Blob([recordingFile()], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `waretrack-${domain().id}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const Icon = ({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) => (
  <button title={title} aria-label={title} onClick={onClick} className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-seg hover:text-ink phone:h-[44px] phone:w-[44px] touch:hit-area">
    {children}
  </button>
)

/** Whether the bar, on a narrow window, reaches under the right-hand column (as the tracker, whose place it takes). */
const reachesUnder = (bar: HTMLElement, layout: HTMLElement) => bar.offsetLeft + bar.offsetWidth + 12 > layout.clientWidth - 410

/**
 * The line of the past: where the replay is, what happened when, and the way back to now. In the tracker's place on a
 * desktop and the headline numbers' on a phone, both of which speak of the present day at a glance.
 */
export function ReplayBar() {
  useLang()
  const phone = usePhone()
  return phone ? <PhoneBar /> : <DeskBar />
}

function Line() {
  const replay = useStore((s) => s.replay)!
  const length = Math.max(1e-6, replay.to - replay.from)
  const share = (at: number) => `${((at - replay.from) / length) * 100}%`
  return (
    // The marks and the handle's middle run along the same stretch: the line less half a handle at either end.
    <div className="relative h-[22px] min-w-0 flex-1 phone:h-[44px]">
      <span className="absolute inset-x-[8px] top-1/2 h-[4px] -translate-y-1/2 rounded-full bg-track">
        <span className="block h-full rounded-full bg-brand" style={{ width: share(replay.at) }} />
      </span>
      <span className="absolute inset-x-[8px] top-0 h-[5px] phone:top-[9px]" aria-hidden>
        {replay.marks.map((m, i) => (
          <span key={i} className={cx('absolute h-[5px] w-[2.5px] -translate-x-1/2 rounded-full', MARK[m.tone] ?? 'bg-faint')} style={{ left: share(m.at) }} />
        ))}
      </span>
      <input
        type="range"
        className="replay-line absolute inset-0 h-full w-full"
        min={replay.from}
        max={replay.to}
        step={length / 1000}
        value={replay.at}
        aria-label={t('Moment shown')}
        aria-valuetext={fmtTime(replay.at)}
        onChange={(e) => seek(Number(e.target.value))}
      />
    </div>
  )
}

function PlayButton({ size }: { size: number }) {
  const speed = useStore((s) => s.speed)
  const replay = useStore((s) => s.replay)!
  const setSpeed = useStore((s) => s.setSpeed)
  const label = speed ? t('Pause') : t('Play')
  return (
    <button
      title={label}
      aria-label={label}
      onClick={() => {
        // Played to its end: from the beginning again.
        if (!speed && replay.at >= replay.to) seek(replay.from)
        setSpeed(speed ? 0 : 1)
      }}
      className="grid shrink-0 place-items-center rounded-full bg-brand text-white transition-colors hover:bg-brand-600"
      style={{ width: size, height: size }}
    >
      {speed ? <Pause size={14} strokeWidth={2.6} fill="currentColor" /> : <Play size={14} strokeWidth={2.6} fill="currentColor" className="ml-[2px]" />}
    </button>
  )
}

/** What had happened last by the moment shown. */
function Latest() {
  const replay = useStore((s) => s.replay)!
  const last = replay.marks.filter((m) => m.at <= replay.at).reduce<(typeof replay.marks)[number] | null>((a, m) => (!a || m.at >= a.at ? m : a), null)
  if (!last) return null
  return (
    <span className="flex min-w-0 items-center gap-[6px]">
      <span className={cx('h-[6px] w-[6px] shrink-0 rounded-full', MARK[last.tone] ?? 'bg-faint')} />
      <span className="truncate">
        {fmtTime(last.at)} · {last.text}
      </span>
    </span>
  )
}

function DeskBar() {
  const replay = useStore((s) => s.replay)!
  const speed = useStore((s) => s.speed)
  const setSpeed = useStore((s) => s.setSpeed)
  const panel = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  useRoomAbove(panel, '--tracker-room', reachesUnder)
  return (
    <motion.div
      ref={panel}
      role="region"
      aria-label={t('Replay')}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute bottom-[26px] left-[31px] z-10 flex h-[121px] w-[860px] flex-col p-[10px] pl-[16px] @max-[930px]:w-[calc(100%-62px)]"
    >
      <div className="flex h-[30px] items-center gap-[9px]">
        <History size={16} strokeWidth={2.2} className="shrink-0 text-brand-ink" />
        <span className="shrink-0 text-[14px] font-bold tracking-[-0.01em] text-ink">{t('Replay')}</span>
        <span className="min-w-0 truncate text-[11px] text-mute">{replay.file ?? t('What this view has watched since it was opened')}</span>
        <span className="ml-auto flex shrink-0 items-center gap-[3px]">
          <Icon title={t('Save this recording')} onClick={save}>
            <Download size={14} strokeWidth={2.2} />
          </Icon>
          {domain().runtime.live() && domain().runtime.history && (
            <Icon title={t('Show what the backend has kept')} onClick={() => void openHistory().then(complain)}>
              <DatabaseBackup size={14} strokeWidth={2.2} />
            </Icon>
          )}
          <Icon title={t('Open a recording')} onClick={() => file.current?.click()}>
            <FolderOpen size={14} strokeWidth={2.2} />
          </Icon>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0]
              e.target.value = ''
              void chosen?.text().then((content) => complain(openRecording(content, chosen.name)))
            }}
          />
          <button onClick={stopReplay} className="ml-[5px] flex h-[27px] items-center gap-[6px] rounded-[8px] bg-brand px-[11px] text-[11.5px] font-semibold text-white transition-colors hover:bg-brand-600 touch:hit-area">
            {t('Back to now')}
          </button>
        </span>
      </div>
      <div className="mt-[7px] flex items-center gap-[12px]">
        <PlayButton size={34} />
        <span className="tnum min-w-[46px] text-[17px] leading-none font-bold tracking-[-0.02em] text-ink">{fmtTime(replay.at)}</span>
        <Line />
        <div className="flex h-[28px] shrink-0 items-center rounded-full bg-seg p-[2px]" role="group" aria-label={t('Playback speed')}>
          {RATES.map((r) => (
            <button key={r} title={t('{n}× speed', { n: r })} aria-pressed={speed === r} onClick={() => setSpeed(r)} className={cx('tnum h-[24px] rounded-full px-[8px] text-[10.5px] font-semibold transition-colors', speed === r ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}>
              {r}×
            </button>
          ))}
        </div>
      </div>
      <div className="tnum mt-[6px] flex items-center justify-between gap-[14px] pl-[46px] text-[11px] text-ink-2">
        <Latest />
        <span className="ml-auto shrink-0 text-mute">
          {fmtTime(replay.from)} – {fmtTime(replay.to)}
        </span>
      </div>
    </motion.div>
  )
}

function PhoneBar() {
  const replay = useStore((s) => s.replay)!
  const makeWay = useMakeWay('strip')
  const side = useSideSheet()
  return (
    <div
      // Where the headline numbers stand, and measured as they are.
      data-kpi
      role="region"
      aria-label={t('Replay')}
      className={cx('card pointer-events-auto absolute inset-x-[8px] top-[64px] z-10 flex h-[54px] items-center gap-[8px] !rounded-[14px] pr-[4px] pl-[8px] transition-[opacity,visibility] duration-200 @min-[736px]:mx-auto @min-[736px]:max-w-[624px]', makeWay && 'invisible opacity-0')}
      style={side ? { right: besideSideCss(sideStripRight()), marginInline: 0, maxWidth: 624 } : undefined}
    >
      <PlayButton size={40} />
      <span className="flex shrink-0 flex-col gap-[3px] leading-none">
        <span className="text-[10.5px] font-semibold text-mute">{t('Replay')}</span>
        <span className="tnum text-[15px] font-bold text-ink">{fmtTime(replay.at)}</span>
      </span>
      <Line />
      <Icon title={t('Back to now')} onClick={stopReplay}>
        <X size={18} strokeWidth={2.2} />
      </Icon>
    </div>
  )
}
