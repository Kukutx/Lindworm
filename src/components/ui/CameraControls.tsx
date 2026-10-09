import { motion } from 'framer-motion'
import { House, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { rotateBy, zoomBy } from '../../scene/camera'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'

function Btn({ title, onClick, active, children }: { title: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={cx('grid h-[31px] w-full place-items-center rounded-[9px] hover:bg-[#eef1f8] active:bg-[#e3e8f4]', active ? 'text-brand' : 'text-ink')}
    >
      {children}
    </button>
  )
}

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

/** Zoom, quarter-turn rotation, home and lens — the only camera chrome on screen. */
export function CameraControls() {
  useLang()
  const goHome = useStore((s) => s.goHome)
  const projection = useStore((s) => s.projection)
  const toggleProjection = useStore((s) => s.toggleProjection)
  const perspective = projection === 'perspective'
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
      <span className="mx-[6px] my-[3px] h-px bg-line" />
      <Btn title={t('Rotate left')} onClick={() => rotateBy(-Math.PI / 4)}>
        <RotateCcw size={14} strokeWidth={2.2} />
      </Btn>
      <Btn title={t('Rotate right')} onClick={() => rotateBy(Math.PI / 4)}>
        <RotateCw size={14} strokeWidth={2.2} />
      </Btn>
      <Btn title={t('Reset view')} onClick={goHome}>
        <House size={14} strokeWidth={2.2} />
      </Btn>
      <span className="mx-[6px] my-[3px] h-px bg-line" />
      <Btn title={perspective ? t('Perspective lens — switch to isometric (P)') : t('Isometric lens — switch to perspective (P)')} active={perspective} onClick={toggleProjection}>
        <LensGlyph perspective={perspective} />
      </Btn>
    </motion.div>
  )
}
