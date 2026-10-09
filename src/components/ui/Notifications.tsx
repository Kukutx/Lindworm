import { AnimatePresence, motion } from 'framer-motion'
import { Bell } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import { eventText, fmtClock } from '../../sim/view'
import { world } from '../../sim/world'
import { useStore, useTick } from '../../store/useStore'
import { cx } from './cx'

const DOT = { green: '#22a559', blue: '#2f5cea', amber: '#e08a1e' }

/** Bell with the live activity feed; the badge clears once the list is opened. */
export function Notifications() {
  useTick()
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const select = useStore((s) => s.select)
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

  return (
    <div ref={ref} className="relative ml-[22px]">
      <button
        className={cx('relative grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-[#f1f3f9]', open && 'bg-[#eef1f8]')}
        aria-label={`${t('Notifications')} · ${unread}`}
        onClick={() => {
          setOpen((o) => !o)
          setSeen(newest)
        }}
      >
        <Bell size={18} strokeWidth={1.9} />
        {unread > 0 && <span className="absolute top-[3px] right-[4px] h-[8px] w-[8px] rounded-full bg-[#ef4444] ring-2 ring-white" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="absolute top-[44px] right-[-6px] w-[318px] origin-top-right rounded-[16px] bg-white/97 p-[6px] shadow-pop backdrop-blur-xl"
          >
            <div className="flex items-baseline justify-between px-[9px] pt-[6px] pb-[5px]">
              <span className="text-[12.5px] font-bold text-ink">{t('Activity')}</span>
              <span className="text-[10.5px] text-mute">{t('live · all sites')}</span>
            </div>
            <div className="thin-scroll max-h-[292px] overflow-y-auto">
              {world.events.slice(0, 14).map((e) => (
                <button
                  key={e.id}
                  className="flex w-full items-start gap-[9px] rounded-[10px] px-[9px] py-[7px] text-left hover:bg-[#f4f6fb]"
                  onClick={() => {
                    select(e.ref)
                    setOpen(false)
                  }}
                >
                  <span className="mt-[5px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: DOT[e.tone] }} />
                  <span className="min-w-0 flex-1 text-[11.5px] leading-[15px] text-ink-2">{eventText(e)}</span>
                  <span className="tnum shrink-0 text-[10.5px] leading-[15px] text-mute">{fmtClock(e.at)}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
