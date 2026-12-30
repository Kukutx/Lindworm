import { Ellipsis, FlaskConical, Footprints, History, Moon, Play, Square, Sun } from 'lucide-react'
import { has } from '../../app/config'
import { domain } from '../../domain'
import { signedIn } from './account'
import { markRunsOn } from '../../hooks/markRunsOn'
import { usePopover } from '../../hooks/usePopover'
import { languages, t } from '../../i18n'
import { showsBusy } from '../../store/busy'
import { keepsPast, toggleReplay } from '../../store/replay'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { Avatar } from './icons'
import { AnimatePresence, motion } from './motion'
import { MenuLine, Segmented } from './primitives'
import { ClockPill, SimClock } from './SimClock'

/**
 * The "More" menu: what a wide desktop top bar shows and a phone's, or a
 * narrow window's, has no room for. Who is signed in, the clock and its speed,
 * theme, language, and the tour, which the phone's camera controls leave out.
 * `desk`: in a narrow desktop window's top bar, sized as its other buttons.
 */
export function MoreMenu({ desk = false }: { desk?: boolean }) {
  useLang()
  const { open, setOpen, close, root, trigger, panel, onBlur } = usePopover()

  return (
    // The menu is placed against the top bar, not this button.
    <div ref={root} className="shrink-0" onBlur={onBlur}>
      <button
        ref={trigger}
        className={cx('grid place-items-center text-ink-2 hover:bg-tile', desk ? 'h-8 w-8 rounded-lg touch:h-[44px] touch:w-[44px] touch:rounded-[12px]' : 'h-[44px] w-[44px] rounded-[12px]', open && 'bg-tile')}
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
            // No taller than the screen below the top bar (a phone on its side): what does not fit scrolls,
            // with a shadow at the foot while it does.
            className="pop thin-scroll @container absolute top-[calc(100%+6px)] right-[8px] max-h-[calc(100dvh-100%-14px)] w-[min(320px,calc(100%_-_16px))] origin-top-right overflow-y-auto overscroll-contain rounded-[16px] p-[4px] shadow-pop outline-none [--foot-pad:4px]"
          >
            <div ref={markRunsOn}>
              <MenuItems onDone={close} desk={desk} />
            </div>
            <div className="card-end" aria-hidden />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** What the menu holds; `onDone` closes it after an action that leaves it. */
export function MenuItems({ onDone, desk = false }: { onDone: () => void; desk?: boolean }) {
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  const tour = useStore((s) => s.tour)
  const replaying = useStore((s) => s.replay !== null)
  const user = signedIn()
  // What the phone's camera controls leave out.
  const items = [
    ...(keepsPast() ? [{ key: 'replay', label: replaying ? t('Back to now') : t('Replay the past'), icon: <History size={14} strokeWidth={2.3} />, act: toggleReplay }] : []),
    ...(has('whatIf') && has('detail') && domain().projector && !replaying ? [{ key: 'whatif', label: t('What if'), icon: <FlaskConical size={14} strokeWidth={2.2} />, act: () => useStore.getState().setWhatIf(true) }] : []),
    ...(showsBusy() ? [{ key: 'busy', label: t('Where it has been busy'), icon: <Footprints size={14} strokeWidth={2.2} />, act: () => useStore.getState().setBusy(true) }] : []),
    ...(has('sun') && has('detail') && domain().sun ? [{ key: 'sun', label: t('Sun and shade'), icon: <Sun size={14} strokeWidth={2.2} />, act: () => useStore.getState().setSunStudy(true) }] : []),
    ...(has('tour') ? [{ key: 'tour', label: tour ? t('Stop the tour') : t('Tour every site'), icon: tour ? <Square size={11} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} />, act: () => useStore.getState().setTour(!tour) }] : []),
  ]
  return (
    <>
      {user && (
        <div className="flex items-center gap-[10px] border-b border-line px-[10px] pt-[8px] pb-[10px]">
          <Avatar size={36} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] font-semibold text-ink">{user.name}</span>
            {/* The built-in role is ours to translate; a deployment's own is shown as given. */}
            {user.role && <span className="block truncate text-[11px] text-mute">{user.role === 'Operations Manager' ? t('Operations Manager') : user.role}</span>}
          </span>
          {/* On a phone the clock stands beside who is signed in where the menu is wide enough for both, so it
              fits a phone on its side; a narrower one keeps it on a line of its own and the role uncut. */}
          {!desk && (
            <span className="hidden @min-[300px]:flex">
              <ClockPill />
            </span>
          )}
        </div>
      )}
      <SimClock menu desk={desk} pillClass={user ? '@min-[300px]:hidden' : undefined} />
      <div className="py-[5px]">
        <MenuLine label={t('Theme')}>
          <Segmented
            label={t('Theme')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: <><Sun size={15} strokeWidth={2} />{t('Light')}</> },
              { value: 'dark', label: <><Moon size={15} strokeWidth={2} />{t('Dark')}</> },
            ]}
          />
        </MenuLine>
        <MenuLine label={t('Language')}>
          <Segmented label={t('Language')} value={lang} onChange={setLang} options={languages().map((l) => ({ value: l.code, label: l.label, lang: l.locale }))} />
        </MenuLine>
      </div>
      {items.length > 0 && (
        <div className="border-t border-line p-[4px]">
          {items.map((item) => (
            <button
              key={item.key}
              className="flex h-[44px] w-full items-center gap-[10px] rounded-[10px] px-[8px] text-left text-[12.5px] font-semibold text-ink hover:bg-tile active:bg-tile"
              onClick={() => {
                onDone()
                item.act()
              }}
            >
              <span className="grid h-[28px] w-[28px] place-items-center rounded-[8px] bg-brand-50 text-brand-ink">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
