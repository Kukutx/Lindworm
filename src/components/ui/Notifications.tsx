import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import { computeAlerts, countUrgent, type Severity } from '../../sim/alerts'
import { alertText, eventText, fmtClock } from '../../sim/view'
import { worldSource } from '../../sim/source'
import { world } from '../../sim/world'
import { useStore, useTick } from '../../store/useStore'
import { cx } from './cx'

const DOT = { green: '#22a559', blue: '#2f5cea', amber: '#e08a1e' }
/** `color` marks the dot; `ink` is the same tone dark enough to read as text in the theme. */
const SEVERITY: Record<Severity, { color: string; ink: string; label: () => string }> = {
  critical: { color: '#e04848', ink: 'var(--color-bad-ink)', label: () => t('Critical') },
  warning: { color: '#e08a1e', ink: 'var(--color-warn-ink)', label: () => t('Warning') },
  info: { color: '#6f7890', ink: 'var(--color-mute)', label: () => t('Notice') },
}

type Tab = 'alerts' | 'activity'

/**
 * Bell with two lists: what needs attention now (alerts, which clear when
 * their cause does) and what has happened (the activity feed). On a `phone`
 * the list opens across the top bar, as wide as the screen allows.
 */
export function Notifications({ phone = false }: { phone?: boolean }) {
  useTick()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('alerts')
  const [seen, setSeen] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const select = useStore((s) => s.select)
  const alerts = computeAlerts()
  const urgent = countUrgent(alerts)
  const newest = world.events[0]?.id ?? 0
  const unread = world.events.filter((e) => e.id > seen).length

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])

  const show = (next: Tab) => {
    setTab(next)
    if (next === 'activity') setSeen(newest)
  }

  return (
    <div ref={ref} className={phone ? 'shrink-0' : 'relative ml-[14px]'}>
      <button
        className={cx('relative grid place-items-center text-ink-2 hover:bg-tile', phone ? 'h-[44px] w-[44px] rounded-[12px]' : 'h-8 w-8 rounded-lg', open && 'bg-tile')}
        aria-label={`${t('Notifications')} · ${urgent}`}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          // Open on whichever list has something to say.
          show(alerts.length ? 'alerts' : 'activity')
        }}
      >
        <Bell size={phone ? 20 : 18} strokeWidth={1.9} />
        {urgent > 0 ? (
          <span
            className={cx(
              'tnum absolute grid place-items-center rounded-full bg-bad-strong leading-none font-bold text-white ring-2 ring-card',
              phone ? 'top-[6px] right-[5px] h-[17px] min-w-[17px] px-[4px] text-[10.5px]' : 'top-[1px] right-[0px] h-[14px] min-w-[14px] px-[3px] text-[9px]',
            )}
          >
            {urgent}
          </span>
        ) : (
          unread > 0 && <span className={cx('absolute h-[8px] w-[8px] rounded-full bg-brand ring-2 ring-card', phone ? 'top-[10px] right-[11px]' : 'top-[3px] right-[4px]')} />
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={cx('pop absolute rounded-[16px] p-[6px] shadow-pop', phone ? 'inset-x-[8px] top-[calc(100%+6px)] origin-top' : 'top-[44px] right-[-6px] w-[330px] origin-top-right')}
          >
            <div className="flex items-center justify-between px-[5px] pt-[3px] pb-[6px]">
              <div className={phone ? 'flex h-[44px] rounded-[12px] bg-seg' : 'flex rounded-[9px] bg-seg p-[2px]'} role="tablist">
                {(['alerts', 'activity'] as const).map((key) => {
                  const label = (
                    <>
                      {key === 'alerts' ? t('Alerts') : t('Activity')}
                      {key === 'alerts' && alerts.length > 0 && <span className={cx('tnum text-[10.5px]', urgent ? 'text-bad' : 'text-mute')}>{alerts.length}</span>}
                    </>
                  )
                  return (
                    <button
                      key={key}
                      role="tab"
                      aria-selected={tab === key}
                      onClick={() => show(key)}
                      className={phone ? 'flex h-full p-[3px]' : cx('flex h-[24px] items-center gap-[5px] rounded-[7px] px-[9px] text-[11.5px] font-semibold transition-all', tab === key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
                    >
                      {phone ? (
                        // The whole 44 px is the target; the pill is drawn inside it.
                        <span className={cx('flex h-full items-center gap-[5px] rounded-[9px] px-[12px] text-[12.5px] font-semibold transition-all', tab === key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2')}>{label}</span>
                      ) : (
                        label
                      )}
                    </button>
                  )
                })}
              </div>
              <span className="pr-[4px] text-[10.5px] text-mute">{worldSource().live ? t('live · all sites') : t('demo · all sites')}</span>
            </div>

            <div className={cx('thin-scroll overflow-y-auto', phone ? 'max-h-[min(440px,calc(100dvh_-_150px))]' : 'max-h-[292px]')}>
              {tab === 'alerts' &&
                (alerts.length ? (
                  alerts.map((a) => (
                    <button
                      key={a.id}
                      className="flex w-full items-start gap-[9px] rounded-[10px] px-[9px] py-[7px] text-left hover:bg-tile @max-[600px]:min-h-[44px] @max-[600px]:py-[9px]"
                      onClick={() => {
                        if (a.ref) select(a.ref)
                        setOpen(false)
                      }}
                    >
                      <span className="mt-[4px] h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: SEVERITY[a.severity].color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] leading-[15px] text-ink @max-[600px]:text-[12.5px] @max-[600px]:leading-[17px]">{alertText(a)}</span>
                        <span className="tnum mt-[1px] block text-[10px] leading-[13px] text-mute @max-[600px]:mt-[2px] @max-[600px]:text-[11px] @max-[600px]:leading-[14px]">
                          <span style={{ color: SEVERITY[a.severity].ink }} className="font-semibold">
                            {SEVERITY[a.severity].label()}
                          </span>
                          {' · '}
                          {t('since {time}', { time: fmtClock(a.since) })}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="flex h-[76px] flex-col items-center justify-center gap-[5px] text-[11.5px] text-mute">
                    <CircleCheck size={18} strokeWidth={2} className="text-ok" />
                    {t('Nothing needs attention')}
                  </div>
                ))}

              {tab === 'activity' &&
                world.events.slice(0, 14).map((e) => (
                  <button
                    key={e.id}
                    className="flex w-full items-start gap-[9px] rounded-[10px] px-[9px] py-[7px] text-left hover:bg-tile @max-[600px]:min-h-[44px] @max-[600px]:py-[9px]"
                    onClick={() => {
                      select(e.ref)
                      setOpen(false)
                    }}
                  >
                    <span className="mt-[5px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: DOT[e.tone] }} />
                    <span className="min-w-0 flex-1 text-[11.5px] leading-[15px] text-ink-2 @max-[600px]:text-[12.5px] @max-[600px]:leading-[17px]">{eventText(e)}</span>
                    <span className="tnum shrink-0 text-[10.5px] leading-[15px] text-mute @max-[600px]:text-[11px] @max-[600px]:leading-[17px]">{fmtClock(e.at)}</span>
                  </button>
                ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
