import { AnimatePresence, motion } from 'framer-motion'
import { Ellipsis, Moon, Play, Square, Sun } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { config, has } from '../../app/config'
import { languages, t } from '../../i18n'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { Avatar } from './icons'
import { Segmented } from './primitives'
import { SimClock } from './SimClock'

/** A labelled line of the menu: the label on the left, its control on the right. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-[12px] px-[10px] py-[5px]">
      <span className="min-w-0 truncate text-[12.5px] text-ink-2">{label}</span>
      <div className="w-[min(184px,62%)] shrink-0">{children}</div>
    </div>
  )
}

/**
 * The phone's "More" menu: what the desktop top bar shows and a phone's has no
 * room for. Who is signed in, the clock and its speed, theme, language, and the
 * tour, which the phone's camera controls leave out.
 */
/** `desk`: in a narrow desktop window's top bar, sized as its other buttons. */
export function MoreMenu({ desk = false }: { desk?: boolean }) {
  useLang()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Closed from inside, the focus goes back to its button rather than to the page.
  const close = () => {
    const back = !!ref.current?.contains(document.activeElement)
    setOpen(false)
    if (back) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    // Open, Tab goes through the menu first; Esc puts the focus back on its button.
    panel.current?.focus()
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    // Esc closes the menu first, rather than also clearing the selection behind it.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])

  return (
    // The menu is placed against the top bar, not this button.
    <div
      ref={ref}
      className="shrink-0"
      // Tabbing on past its last item closes it, as Esc would; it is not left open behind the focus.
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={trigger}
        className={cx('grid place-items-center text-ink-2 hover:bg-tile', desk ? 'h-8 w-8 rounded-lg' : 'h-[44px] w-[44px] rounded-[12px]', open && 'bg-tile')}
        aria-label={t('More')}
        title={t('More')}
        aria-expanded={open}
        aria-controls="more-menu"
        onClick={() => setOpen((o) => !o)}
      >
        <Ellipsis size={desk ? 18 : 20} strokeWidth={2} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panel}
            id="more-menu"
            role="dialog"
            tabIndex={-1}
            aria-label={t('More')}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="pop absolute top-[calc(100%+6px)] right-[8px] outline-none w-[min(320px,calc(100%_-_16px))] origin-top-right rounded-[16px] p-[4px] shadow-pop"
          >
            <MenuItems onDone={close} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** What the menu holds; `onDone` closes it after an action that leaves it. */
export function MenuItems({ onDone }: { onDone: () => void }) {
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  const tour = useStore((s) => s.tour)
  const user = has('account') ? config.user : null
  return (
    <>
      {user && (
        <div className="flex items-center gap-[10px] border-b border-line px-[10px] pt-[8px] pb-[10px]">
          <Avatar size={36} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[13px] font-semibold text-ink">{user.name}</span>
            {/* The built-in role is ours to translate; a deployment's own is shown as given. */}
            {user.role && <span className="block truncate text-[11px] text-mute">{user.role === 'Operations Manager' ? t('Operations Manager') : user.role}</span>}
          </span>
        </div>
      )}
      <div className="border-b border-line px-[10px] py-[10px]">
        <SimClock menu />
      </div>
      <div className="py-[5px]">
        <Line label={t('Theme')}>
          <Segmented
            label={t('Theme')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: <><Sun size={15} strokeWidth={2} />{t('Light')}</> },
              { value: 'dark', label: <><Moon size={15} strokeWidth={2} />{t('Dark')}</> },
            ]}
          />
        </Line>
        <Line label={t('Language')}>
          <Segmented label={t('Language')} value={lang} onChange={setLang} options={languages().map((l) => ({ value: l.code, label: l.label }))} />
        </Line>
      </div>
      {has('tour') && (
        <div className="border-t border-line p-[4px]">
          <button
            className="flex h-[44px] w-full items-center gap-[10px] rounded-[10px] px-[8px] text-left text-[12.5px] font-semibold text-ink hover:bg-tile active:bg-tile"
            onClick={() => {
              useStore.getState().setTour(!tour)
              onDone()
            }}
          >
            <span className="grid h-[28px] w-[28px] place-items-center rounded-[8px] bg-brand-50 text-brand-ink">
              {tour ? <Square size={11} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} />}
            </span>
            {tour ? t('Stop the tour') : t('Tour every site')}
          </button>
        </div>
      )}
    </>
  )
}
