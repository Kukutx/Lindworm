import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { has } from '../../app/config'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { showsBusy } from '../../store/busy'
import { keepsPast } from '../../store/replay'
import { useLang, useStore } from '../../store/useStore'
import { modalKey } from './modal'
import { AnimatePresence, motion } from './motion'

const Key = ({ children }: { children: string }) => (
  <kbd className="tnum grid h-[20px] min-w-[20px] place-items-center rounded-[5px] border border-line-2 bg-tile px-[5px] font-sans text-[10.5px] font-semibold text-ink-2">{children}</kbd>
)

/** Every keyboard shortcut that applies to this deployment, on one card. Opened with `?`. */
export function ShortcutsHelp() {
  useLang()
  const open = useStore((s) => s.help)
  const close = () => useStore.setState({ help: false })

  const card = useRef<HTMLDivElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    // Focus moves into the card, and goes back where it was when the card closes.
    const before = document.activeElement
    closer.current?.focus()
    const key = (e: KeyboardEvent) => modalKey(e, card.current, document.activeElement, () => useStore.setState({ help: false }))
    // Before the app's own handlers, so keys act on the card and nothing behind it.
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [open])

  // Only what this deployment actually offers is listed, named as the buttons and the More tools menu name it.
  const rows: [string[], string][] = [
    [['←', '↑', '↓', '→'], t('Pan')],
    ...(domain().storeys ? [[['PgUp', 'PgDn'], t('Up or down a floor')] as [string[], string]] : []),
    [['+', '−'], t('Zoom')],
    [['Q'], t('Rotate left')],
    [['E'], t('Rotate right')],
    [domain().places.length > 1 ? ['1', '…', String(Math.min(9, domain().places.length))] : ['1'], t('Jump to a site')],
    [['0'], t('Network overview')],
    [['H'], t('Reset view')],
    [['F'], t('Follow the selected vehicle')],
    [['P'], t('Perspective or isometric lens')],
    ...(has('interior') && domain().interior ? [[['I'], t('Step inside the building, or back out')] as [string[], string]] : []),
    ...(has('minimap') && domain().map ? [[['M'], t('Show or hide the map')] as [string[], string]] : []),
    ...(has('tour') ? [[['T'], t('Start or stop the tour')] as [string[], string]] : []),
    ...(keepsPast() ? [[['R'], t('Replay the past, or come back')] as [string[], string]] : []),
    ...(has('whatIf') && domain().projector ? [[['W'], t('Try a what-if')] as [string[], string]] : []),
    ...(showsBusy() ? [[['B'], t('Show or hide where it has been busy')] as [string[], string]] : []),
    ...(has('sun') && domain().sun ? [[['S'], t('Look at the sun and the shadows')] as [string[], string]] : []),
    ...(!domain().runtime.live() && !domain().runtime.still?.() ? [[['Space'], t('Pause or resume')] as [string[], string]] : []),
    ...(has('search') ? [[['/'], t('Search')] as [string[], string]] : []),
    [['Esc'], t('Clear the selection')],
    [['?'], t('Show or hide this list')],
  ]

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-[rgb(18_26_48/0.28)]"
          onClick={close}
        >
          <motion.div
            ref={card}
            role="dialog"
            aria-modal="true"
            aria-label={t('Keyboard shortcuts')}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="pop w-[380px] rounded-[16px] p-[16px] shadow-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-[10px]">
              <span className="text-[14px] font-bold text-ink">{t('Keyboard shortcuts')}</span>
              <button className="grid h-[24px] w-[24px] place-items-center rounded-md text-mute hover:bg-tile hover:text-ink" onClick={close} aria-label={t('Close')} ref={closer}>
                <X size={14} strokeWidth={2.4} />
              </button>
            </div>
            <div className="grid grid-cols-[auto_1fr] items-center gap-x-[14px] gap-y-[7px]">
              {rows.map(([keys, label]) => (
                <div key={label} className="contents">
                  <span className="flex gap-[3px]">
                    {keys.map((k) => (
                      <Key key={k}>{k}</Key>
                    ))}
                  </span>
                  <span className="text-[12px] text-ink-2">{label}</span>
                </div>
              ))}
            </div>
            <div className="mt-[12px] border-t border-line pt-[9px] text-[11px] leading-[1.5] text-mute">{has('interior') && domain().interior ? t('Drag to pan, scroll to zoom, right-drag to turn. Double-click a building to step inside.') : t('Drag to pan, scroll to zoom, right-drag to turn.')}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
