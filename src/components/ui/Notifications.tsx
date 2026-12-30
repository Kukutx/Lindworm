import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CircleCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePopover } from '../../hooks/usePopover'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { fmtInt, fmtTime } from '../../i18n/format'
import { useStore, useTick } from '../../store/useStore'
import { cx } from './cx'
import { moveFocus, tabKeys } from './roving'
import { pointOut } from './pointOut'
import { SEVERITY } from './severity'

const DOT = { green: '#22a559', blue: '#2f5cea', amber: '#e08a1e', red: '#e04848' }

type Tab = 'alerts' | 'activity'

/**
 * Bell with two lists: what needs attention now (alerts, which clear when
 * their cause does) and what has happened (the activity feed). On a `phone`
 * the list opens across the top bar, as wide as the screen allows. Opened,
 * the focus is on its first row, and the arrows, Home and End move along them.
 */
export function Notifications({ phone = false }: { phone?: boolean }) {
  useTick()
  const { open, setOpen, close, root, trigger, panel, onBlur } = usePopover()
  const [tab, setTab] = useState<Tab>('alerts')
  const [seen, setSeen] = useState(0)
  const select = useStore((s) => s.select)
  const alerts = domain().alerts()
  const urgent = alerts.filter((a) => a.severity !== 'info').length
  const events = domain().events()
  const newest = events[0]?.id ?? 0
  const unread = events.filter((e) => e.id > seen).length

  const show = (next: Tab) => {
    setTab(next)
    if (next === 'activity') setSeen(newest)
  }

  // Opened, the focus goes to the first row, as in the site menu; the panel keeps it when the list is empty.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('#notifications-list button')?.focus()
  }, [open, panel])

  return (
    <div ref={root} className={phone ? 'shrink-0' : 'relative ml-[14px]'} onBlur={onBlur}>
      <button
        ref={trigger}
        className={cx('relative grid place-items-center text-ink-2 hover:bg-tile', phone ? 'h-[44px] w-[44px] rounded-[12px]' : 'h-8 w-8 rounded-lg touch:h-[44px] touch:w-[44px] touch:rounded-[12px]', open && 'bg-tile')}
        aria-label={`${t('Notifications')} · ${urgent}`}
        aria-expanded={open}
        aria-controls="notifications"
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
            ref={panel}
            id="notifications"
            role="dialog"
            tabIndex={-1}
            aria-label={t('Notifications')}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={cx('pop absolute rounded-[16px] p-[6px] shadow-pop outline-none', phone ? 'inset-x-[8px] top-[calc(100%+6px)] origin-top' : 'top-[44px] right-[-6px] w-[330px] origin-top-right')}
          >
            <div className="flex items-center justify-between px-[5px] pt-[3px] pb-[6px]">
              <div className={phone ? 'flex h-[44px] rounded-[12px] bg-seg' : 'flex rounded-[9px] bg-seg p-[2px]'} role="tablist" onKeyDown={tabKeys}>
                {(['alerts', 'activity'] as const).map((key) => {
                  const label = (
                    <>
                      {key === 'alerts' ? t('Alerts') : t('Activity')}
                      {key === 'alerts' && alerts.length > 0 && <span className={cx('tnum text-[10.5px]', urgent ? 'text-bad' : 'text-mute')}>{fmtInt(alerts.length)}</span>}
                    </>
                  )
                  return (
                    <button
                      key={key}
                      id={`notifications-tab-${key}`}
                      role="tab"
                      aria-selected={tab === key}
                      aria-controls="notifications-list"
                      tabIndex={tab === key ? 0 : -1}
                      onClick={() => show(key)}
                      className={phone ? 'flex h-full p-[3px]' : cx('flex h-[24px] items-center gap-[5px] rounded-[7px] px-[9px] text-[11.5px] font-semibold transition-all touch:h-[40px] touch:px-[12px]', tab === key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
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
              <span className="pr-[4px] text-[10.5px] text-mute">{domain().runtime.live() ? t('live · all sites') : domain().runtime.still?.() ? '' : t('demo · all sites')}</span>
            </div>

            <div
              id="notifications-list"
              role="tabpanel"
              aria-labelledby={`notifications-tab-${tab}`}
              onKeyDown={(e) => moveFocus(e, 'button')}
              className={cx('thin-scroll inset-focus overflow-y-auto', phone ? 'max-h-[min(440px,calc(100dvh_-_150px))]' : 'max-h-[292px]')}
            >
              {tab === 'alerts' &&
                (alerts.length ? (
                  alerts.map((a) => (
                    <button
                      key={a.id}
                      className="flex w-full items-start gap-[9px] rounded-[10px] px-[9px] py-[7px] text-left hover:bg-tile phone:min-h-[44px] phone:py-[9px] touch:min-h-[44px]"
                      onClick={() => {
                        if (a.ref) select(a.ref)
                        close()
                        const { part } = a
                        if (part === undefined) return
                        // Once the sheet has settled for what the pick let go of: a card closed puts it back as it was.
                        requestAnimationFrame(() => {
                          // Read on the place's own card, which a phone holds in its sheet.
                          if (phone) {
                            useStore.getState().showSite(true)
                            useStore.getState().setSheet(true)
                          }
                          pointOut(part)
                        })
                      }}
                    >
                      <span className="mt-[4px] h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: SEVERITY[a.severity].color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] leading-[15px] text-ink phone:text-[12.5px] phone:leading-[17px]">{a.text}</span>
                        <span className="tnum mt-[1px] block text-[10px] leading-[13px] text-mute phone:mt-[2px] phone:text-[11px] phone:leading-[14px]">
                          <span style={{ color: SEVERITY[a.severity].ink }} className="font-semibold">
                            {SEVERITY[a.severity].label()}
                          </span>
                          {' · '}
                          {t('since {time}', { time: fmtTime(a.since) })}
                        </span>
                        {!!a.affects?.length && (
                          <span className="tnum mt-[2px] line-clamp-2 block text-[10px] leading-[13px] text-ink-2 phone:text-[11px] phone:leading-[14px]">
                            {t('Affects')}: {a.affects.map((x) => x.text).join('; ')}
                          </span>
                        )}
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
                events.slice(0, 14).map((e) => (
                  <button
                    key={e.id}
                    className="flex w-full items-start gap-[9px] rounded-[10px] px-[9px] py-[7px] text-left hover:bg-tile phone:min-h-[44px] phone:py-[9px] touch:min-h-[44px] touch:py-[13px]"
                    onClick={() => {
                      select(e.ref)
                      close()
                    }}
                  >
                    <span className="mt-[5px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: DOT[e.tone] }} />
                    <span className="min-w-0 flex-1 text-[11.5px] leading-[15px] text-ink-2 phone:text-[12.5px] phone:leading-[17px]">{e.text}</span>
                    <span className="tnum shrink-0 text-[10.5px] leading-[15px] text-mute phone:text-[11px] phone:leading-[17px]">{fmtTime(e.at)}</span>
                  </button>
                ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
