import { motion } from 'framer-motion'
import { Camera, DoorOpen, House, Keyboard, LogOut, Maximize, Minimize, Minus, Play, Plus, RotateCcw, RotateCw, Square } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { has } from '../../app/config'
import { PHONE_PEEK, PHONE_SHEET } from '../../app/layout'
import { usePhone } from '../../hooks/usePhone'
import { t } from '../../i18n'
import { rotateBy, zoomBy } from '../../scene/camera'
import { captureScene } from '../../scene/capture'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'

function Btn({ title, onClick, active, disabled, big, children }: { title: string; onClick: () => void; active?: boolean; disabled?: boolean; big?: boolean; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cx('grid w-full place-items-center hover:bg-seg active:bg-track disabled:pointer-events-none disabled:opacity-35', big ? 'h-[44px] rounded-[11px]' : 'h-[31px] rounded-[9px]', active ? 'text-brand-ink' : 'text-ink')}
    >
      {children}
    </button>
  )
}

const Rule = () => <span className="mx-[6px] my-[3px] h-px bg-line" />

/** A cube drawn receding (perspective) or with parallel edges (isometric). */
function LensGlyph({ perspective }: { perspective: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      {perspective ? (
        <>
          <path d="M2 5.2 8 3.4l6 1.8v6.2l-6 2.4-6-2.4Z" />
          <path d="M2 5.2 8 7.4l6-2.2M8 7.4v6.4" />
        </>
      ) : (
        <>
          <path d="M8 1.8 13.6 5v6.2L8 14.4 2.4 11.2V5Z" />
          <path d="M2.4 5 8 8.2 13.6 5M8 8.2v6.2" />
        </>
      )}
    </svg>
  )
}

function useFullscreen() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  return [on, toggle] as const
}

/** Saves a still of the 3D scene, named for where and when it was taken. */
function saveScreenshot(name: string) {
  const url = captureScene()
  if (!url) return false
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.png`
  a.click()
  return true
}

/**
 * On a phone: only zoom and the home view, sized for a finger, at the right
 * edge just above the bottom sheet. Turning is a two-finger twist there.
 */
function PhoneControls() {
  const inside = useStore((s) => s.inside)
  const goHome = useStore((s) => s.goHome)
  const sheet = useStore((s) => s.sheet)
  return (
    <motion.div
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute right-[8px] z-10 flex w-[48px] flex-col gap-[1px] !rounded-[14px] p-[2px] transition-[bottom] duration-300 ease-out"
      style={{ bottom: sheet ? `calc(${PHONE_SHEET * 100}% + 10px)` : PHONE_PEEK + 10 }}
    >
      <Btn big title={t('Zoom in')} onClick={() => zoomBy(1.3)}>
        <Plus size={19} strokeWidth={2.1} />
      </Btn>
      <Btn big title={t('Zoom out')} onClick={() => zoomBy(1 / 1.3)}>
        <Minus size={19} strokeWidth={2.1} />
      </Btn>
      <Rule />
      <Btn big title={t('Reset view')} onClick={() => (inside ? useStore.getState().focusSelection() : goHome())}>
        <House size={17} strokeWidth={2.1} />
      </Btn>
    </motion.div>
  )
}

/** Camera and view tools: zoom, turn, home, lens; step inside a building; tour, still, full screen. */
export function CameraControls() {
  useLang()
  return usePhone() ? <PhoneControls /> : <DeskControls />
}

// A mouse or trackpad suggests a keyboard too; a touch-only tablet has no use for the shortcut list.
const keyboard = typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches

function DeskControls() {
  const goHome = useStore((s) => s.goHome)
  const projection = useStore((s) => s.projection)
  const toggleProjection = useStore((s) => s.toggleProjection)
  const inside = useStore((s) => s.inside)
  const overview = useStore((s) => s.overview)
  const tour = useStore((s) => s.tour)
  const help = useStore((s) => s.help)
  const perspective = projection === 'perspective'
  const [fullscreen, toggleFullscreen] = useFullscreen()

  const still = () => {
    const s = useStore.getState()
    const where = s.inside ? `${s.inside}-inside` : s.overview ? 'network' : s.activeSite
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    s.toast(saveScreenshot(`waretrack-${where}-${stamp}`) ? t('Screenshot saved') : t('The scene is not ready yet'), 'green')
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute top-[79px] right-[373px] z-10 flex w-[37px] flex-col gap-[1px] !rounded-[13px] p-[3px]"
    >
      <Btn title={t('Zoom in')} onClick={() => zoomBy(1.3)}>
        <Plus size={16} strokeWidth={2.1} />
      </Btn>
      <Btn title={t('Zoom out')} onClick={() => zoomBy(1 / 1.3)}>
        <Minus size={16} strokeWidth={2.1} />
      </Btn>
      <Rule />
      <Btn title={t('Rotate left')} onClick={() => rotateBy(-Math.PI / 4)}>
        <RotateCcw size={14} strokeWidth={2.2} />
      </Btn>
      <Btn title={t('Rotate right')} onClick={() => rotateBy(Math.PI / 4)}>
        <RotateCw size={14} strokeWidth={2.2} />
      </Btn>
      <Btn title={t('Reset view')} onClick={() => (inside ? useStore.getState().focusSelection() : goHome())}>
        <House size={14} strokeWidth={2.2} />
      </Btn>
      <Rule />
      <Btn title={perspective ? t('Perspective lens — switch to isometric (P)') : t('Isometric lens — switch to perspective (P)')} active={perspective} onClick={toggleProjection}>
        <LensGlyph perspective={perspective} />
      </Btn>
      {inside ? (
        <Btn title={t('Back to the yard (I)')} active onClick={() => useStore.getState().exitSite()}>
          <LogOut size={14} strokeWidth={2.2} />
        </Btn>
      ) : (
        has('interior') && (
          <Btn title={t('Step inside this building (I)')} disabled={overview} onClick={() => useStore.getState().enterSite(useStore.getState().activeSite)}>
            <DoorOpen size={15} strokeWidth={2.1} />
          </Btn>
        )
      )}
      {(has('tour') || has('capture')) && <Rule />}
      {has('tour') && (
        <Btn title={tour ? t('Stop the tour (T)') : t('Tour every site (T)')} active={tour} onClick={() => useStore.getState().setTour(!tour)}>
          {tour ? <Square size={12} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} />}
        </Btn>
      )}
      {has('capture') && (
        <>
          <Btn title={t('Save a screenshot')} onClick={still}>
            <Camera size={14} strokeWidth={2.1} />
          </Btn>
          <Btn title={fullscreen ? t('Leave full screen') : t('Full screen')} active={fullscreen} onClick={toggleFullscreen}>
            {fullscreen ? <Minimize size={14} strokeWidth={2.2} /> : <Maximize size={14} strokeWidth={2.2} />}
          </Btn>
        </>
      )}
      {keyboard && (
        <>
          <Rule />
          <Btn title={t('Keyboard shortcuts (?)')} active={help} onClick={() => useStore.setState({ help: !help })}>
            <Keyboard size={15} strokeWidth={2} />
          </Btn>
        </>
      )}
    </motion.div>
  )
}
