import { Pause, Play } from 'lucide-react'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { fmtTime } from '../../i18n/format'
import { useStore, useTick, type SimSpeed } from '../../store/useStore'
import { cx } from './cx'
import { MenuLine, Segmented } from './primitives'

const RATES: SimSpeed[] = [1, 2, 4]

/** The clock and where its time comes from: the demo simulation, paused or running, or a backend and its link. */
export function ClockPill() {
  useTick()
  const speed = useStore((s) => s.speed)
  const replay = useStore((s) => s.replay !== null)
  const live = domain().runtime.live()
  const still = !replay && !live && !!domain().runtime.still?.()
  const paused = !replay && !live && !still && speed === 0
  const link = replay ? 'replay' : domain().runtime.link()
  // Green is for a backend that is up; the running demo is the brand's colour, so it never reads as live.
  const tone = replay ? 'past' : paused || still ? 'idle' : link === 'offline' ? 'down' : link === 'connecting' ? 'wait' : live ? 'ok' : 'demo'
  // "Live" only for a backend's real state: the built-in simulation says what it is.
  const label = replay ? t('Replay') : still ? t('Static data') : paused ? t('Paused') : link === 'offline' ? t('Offline') : link === 'connecting' ? t('Connecting') : live ? t('Live') : t('Demo')
  return (
    <div
      title={replay ? t('What this view shows happened earlier') : still ? t('Nothing reports here: this is what the model says of it') : live ? t('Following the operations backend') : t('Built-in demo simulation')}
      className={cx(
        'flex h-[28px] shrink-0 items-center gap-[7px] rounded-full pr-[11px] pl-[10px] transition-colors',
        tone === 'ok' && 'bg-ok-bg',
        tone === 'demo' && 'bg-brand-50',
        tone === 'idle' && 'bg-seg',
        tone === 'past' && 'bg-ink',
        tone === 'wait' && 'bg-warn-bg',
        tone === 'down' && 'bg-bad-bg',
      )}
    >
      <span
        className={cx(
          'h-[7px] w-[7px] rounded-full',
          tone === 'ok' && 'live-dot bg-ok text-ok',
          tone === 'demo' && 'bg-brand',
          tone === 'idle' && 'bg-faint',
          tone === 'past' && 'bg-card',
          tone === 'wait' && 'live-dot bg-warn text-warn',
          tone === 'down' && 'bg-bad',
        )}
      />
      <span
        className={cx('text-[12px] font-semibold', tone === 'ok' && 'text-ok-ink', tone === 'demo' && 'text-brand-ink', tone === 'idle' && 'text-mute', tone === 'past' && 'text-card', tone === 'wait' && 'text-warn-ink', tone === 'down' && 'text-bad-ink')}
      >
        {label}
      </span>
      <span className={cx('tnum text-[12px] font-semibold', replay ? 'text-card' : 'text-ink')}>{fmtTime(domain().runtime.clock())}</span>
    </div>
  )
}

/**
 * The clock (`ClockPill`) and, for the demo simulation, its pause and speed.
 * `menu`: laid out for the More menu, with controls sized for a finger, the
 * pill on a line of its own with `pill`, which `pillClass` may hide where the
 * menu shows it beside who is signed in instead; `desk`: the desktop's, where
 * the clock itself stays in the top bar.
 */
export function SimClock({ menu = false, desk = false, pill = !desk, pillClass }: { menu?: boolean; desk?: boolean; pill?: boolean; pillClass?: string }) {
  useTick()
  const speed = useStore((s) => s.speed)
  const setSpeed = useStore((s) => s.setSpeed)
  // A replay runs at the same controls, a backend's too.
  // Nor is there a speed where nothing goes on.
  const live = useStore((s) => s.replay === null) && (domain().runtime.live() || !!domain().runtime.still?.())
  const paused = !live && speed === 0

  if (menu) {
    // On a desktop the clock stays in the top bar: the menu holds only its speed.
    if (live && !pill) return null
    return (
      // A backend's clock has no speed: where its pill is hidden, so is the whole line.
      <div className={cx('border-b border-line py-[5px]', live && pillClass)}>
        {pill && (
          <div className={cx('flex px-[10px] pt-[5px] pb-[3px]', pillClass)}>
            <ClockPill />
          </div>
        )}
        {/* Named as the theme and the language below it are. */}
        {!live && (
          <MenuLine label={t('Simulation speed')}>
            <Segmented
              label={t('Simulation speed')}
              value={speed}
              onChange={setSpeed}
              options={[
                { value: 0, label: <Pause size={13} strokeWidth={2.6} fill="currentColor" />, title: t('Pause') },
                ...RATES.map((r) => ({ value: r, label: `${r}×`, title: t('{n}× speed', { n: r }) })),
              ]}
            />
          </MenuLine>
        )}
      </div>
    )
  }

  return (
    <div className="ml-[14px] flex items-center gap-[6px]">
      <ClockPill />
      {!live && (
        <div className="flex h-[28px] items-center rounded-full bg-seg p-[2px] @max-[1300px]:hidden touch:hidden" role="group" aria-label={t('Simulation speed')}>
          <button
            title={paused ? t('Resume (Space)') : t('Pause (Space)')}
            aria-label={paused ? t('Resume') : t('Pause')}
            onClick={() => setSpeed(paused ? 1 : 0)}
            className={cx('grid h-[24px] w-[26px] place-items-center rounded-full transition-colors', paused ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
          >
            {paused ? <Play size={11} strokeWidth={2.6} fill="currentColor" /> : <Pause size={11} strokeWidth={2.6} fill="currentColor" />}
          </button>
          {RATES.map((r) => (
            <button
              key={r}
              title={t('{n}× speed', { n: r })}
              onClick={() => setSpeed(r)}
              className={cx('tnum h-[24px] rounded-full px-[7px] text-[10.5px] font-semibold transition-colors', speed === r ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
            >
              {r}×
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
