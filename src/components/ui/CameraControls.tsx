import { AnimatePresence, motion } from 'framer-motion'
import { Camera, DoorOpen, Ellipsis, House, Keyboard, LogOut, Maximize, Minimize, Minus, Play, Plus, RotateCcw, RotateCw, Square } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { has } from '../../app/config'
import { PHONE_PEEK, PHONE_SHEET } from '../../app/layout'
import { useMakeWay, usePhone } from '../../hooks/usePhone'
import { usePopover } from '../../hooks/usePopover'
import { useUiScale } from '../../hooks/useUiScale'
import { t } from '../../i18n'
import { rotateBy, zoomBy } from '../../scene/camera'
import { captureScene } from '../../scene/capture'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { toolsThatFit } from './toolbar'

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

/** Saves a still of the 3D scene, named for where and when it was taken, and says whether it could. */
function still() {
  const s = useStore.getState()
  const url = captureScene()
  if (url) {
    const where = s.inside ? `${s.inside}-inside` : s.overview ? 'network' : s.activeSite
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const a = document.createElement('a')
    a.href = url
    a.download = `waretrack-${where}-${stamp}.png`
    a.click()
  }
  s.toast(url ? t('Screenshot saved') : t('The scene is not ready yet'), 'green')
}

/**
 * On a phone: only zoom and the home view, sized for a finger, at the right
 * edge just above the bottom sheet. Turning is a two-finger twist there. On a
 * screen too short for them beside the open sheet they make way; a pinch zooms.
 */
function PhoneControls() {
  const inside = useStore((s) => s.inside)
  const goHome = useStore((s) => s.goHome)
  const sheet = useStore((s) => s.sheet)
  const makeWay = useMakeWay('controls')
  return (
    <motion.div
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
      aria-hidden={makeWay || undefined}
      className={cx(
        'card pointer-events-auto absolute right-[8px] z-10 flex w-[48px] flex-col gap-[1px] !rounded-[14px] p-[2px] transition-[bottom,opacity,visibility] duration-300 ease-out',
        makeWay && 'invisible opacity-0',
      )}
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

interface Tool {
  key: string
  title: string
  /** Its wording in the More tools menu, where it differs from the button's title: what it does. */
  label?: string
  icon: ReactNode
  onClick: () => void
  active?: boolean
  disabled?: boolean
}

/** The height of `el`, kept current. */
function useHeight(el: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState(Infinity)
  useLayoutEffect(() => {
    const node = el.current
    if (!node) return
    const measure = () => setHeight(node.clientHeight)
    const watch = new ResizeObserver(measure)
    watch.observe(node)
    measure()
    return () => watch.disconnect()
  }, [el])
  return height
}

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
  const place = useRef<HTMLDivElement>(null)
  const room = useHeight(place)

  // In groups, most used first: a short window keeps the first and folds the rest into a menu.
  const groups: Tool[][] = [
    [
      { key: 'in', title: t('Zoom in'), icon: <Plus size={16} strokeWidth={2.1} />, onClick: () => zoomBy(1.3) },
      { key: 'out', title: t('Zoom out'), icon: <Minus size={16} strokeWidth={2.1} />, onClick: () => zoomBy(1 / 1.3) },
    ],
    [
      { key: 'left', title: t('Rotate left'), icon: <RotateCcw size={14} strokeWidth={2.2} />, onClick: () => rotateBy(-Math.PI / 4) },
      { key: 'right', title: t('Rotate right'), icon: <RotateCw size={14} strokeWidth={2.2} />, onClick: () => rotateBy(Math.PI / 4) },
      { key: 'home', title: t('Reset view'), icon: <House size={14} strokeWidth={2.2} />, onClick: () => (inside ? useStore.getState().focusSelection() : goHome()) },
    ],
    [
      {
        key: 'lens',
        title: perspective ? t('Perspective lens — switch to isometric (P)') : t('Isometric lens — switch to perspective (P)'),
        label: perspective ? t('Switch to isometric (P)') : t('Switch to perspective (P)'),
        icon: <LensGlyph perspective={perspective} />,
        onClick: toggleProjection,
        active: perspective,
      },
      ...(inside
        ? [{ key: 'inside', title: t('Back to the yard (I)'), icon: <LogOut size={14} strokeWidth={2.2} />, onClick: () => useStore.getState().exitSite(), active: true }]
        : has('interior')
          ? [{ key: 'inside', title: t('Step inside this building (I)'), icon: <DoorOpen size={15} strokeWidth={2.1} />, onClick: () => useStore.getState().enterSite(useStore.getState().activeSite), disabled: overview }]
          : []),
    ],
    [
      ...(has('tour')
        ? [{ key: 'tour', title: tour ? t('Stop the tour (T)') : t('Tour every site (T)'), icon: tour ? <Square size={12} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} />, onClick: () => useStore.getState().setTour(!tour), active: tour }]
        : []),
      ...(has('capture')
        ? [
            { key: 'still', title: t('Save a screenshot'), icon: <Camera size={14} strokeWidth={2.1} />, onClick: still },
            { key: 'full', title: fullscreen ? t('Leave full screen') : t('Full screen'), icon: fullscreen ? <Minimize size={14} strokeWidth={2.2} /> : <Maximize size={14} strokeWidth={2.2} />, onClick: toggleFullscreen, active: fullscreen },
          ]
        : []),
    ],
    keyboard ? [{ key: 'keys', title: t('Keyboard shortcuts (?)'), icon: <Keyboard size={15} strokeWidth={2} />, onClick: () => useStore.setState({ help: !help }), active: help }] : [],
  ].filter((group) => group.length)

  const shown = toolsThatFit(
    groups.map((group) => group.length),
    room,
  )
  const rest = groups.flat().slice(shown)
  let left = shown

  return (
    // The column ends above the operations panel; what does not fit goes into a menu at its foot,
    // which opens over the panels beside it.
    <div ref={place} className="pointer-events-none absolute top-[79px] right-[373px] bottom-[max(var(--ops-room,16px),var(--tracker-room,16px))] z-20 w-[37px]">
      <motion.div
        initial={{ opacity: 0, x: 10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="card pointer-events-auto relative flex w-full flex-col gap-[1px] !rounded-[13px] p-[3px]"
      >
        {groups.map((group, i) => {
          const take = group.slice(0, Math.max(0, left))
          left -= take.length
          return (
            take.length > 0 && (
              <Fragment key={group[0].key}>
                {i > 0 && <Rule />}
                {take.map((tool) => (
                  <Btn key={tool.key} title={tool.title} active={tool.active} disabled={tool.disabled} onClick={tool.onClick}>
                    {tool.icon}
                  </Btn>
                ))}
              </Fragment>
            )
          )
        })}
        {rest.length > 0 && (
          <>
            <Rule />
            <MoreTools tools={rest} />
          </>
        )}
      </motion.div>
    </div>
  )
}

/**
 * The tools a short window has no room for, named in full, in a menu to the
 * left of the column: level with its foot, or with its head when the menu is
 * the taller, so it never runs up under the top bar; and never past the
 * window's foot, the rest scrolling.
 */
function MoreTools({ tools }: { tools: Tool[] }) {
  const { open, setOpen, close, root, trigger, panel, onBlur } = usePopover()
  const column = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<number>()
  // The desktop's zoom (App.tsx): the room is in the layout's own px.
  const scale = useUiScale()
  // Measured as it opens, before it is drawn, and again as the window's height changes (the popover stays
  // open for that); a change that also changes the scale is measured once more when the new scale is drawn.
  useLayoutEffect(() => {
    if (!open) return
    const measure = () => {
      const top = column.current?.getBoundingClientRect().top
      if (top !== undefined) setRoom((window.innerHeight - top) / scale - 12)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [open, scale])
  return (
    <div ref={root} onBlur={onBlur}>
      <button
        ref={trigger}
        title={t('More tools')}
        aria-label={t('More tools')}
        aria-expanded={open}
        aria-controls="more-tools"
        onClick={() => setOpen((o) => !o)}
        className={cx('grid h-[31px] w-full place-items-center rounded-[9px] hover:bg-seg active:bg-track', open ? 'bg-seg text-brand-ink' : 'text-ink')}
      >
        <Ellipsis size={16} strokeWidth={2.1} />
      </button>
      <div ref={column} className="pointer-events-none absolute inset-y-0 right-[calc(100%+10px)] flex flex-col justify-end-safe">
        <AnimatePresence>
          {open && (
            <motion.div
              ref={panel}
              id="more-tools"
              role="dialog"
              tabIndex={-1}
              aria-label={t('More tools')}
              initial={{ opacity: 0, x: 6, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 4, scale: 0.98 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              style={{ maxHeight: room }}
              className="pop thin-scroll pointer-events-auto w-[244px] shrink-0 origin-bottom-right overflow-y-auto rounded-[14px] p-[4px] shadow-pop outline-none"
            >
              {tools.map((tool) => (
                <button
                  key={tool.key}
                  aria-pressed={tool.label ? undefined : tool.active}
                  disabled={tool.disabled}
                  onClick={() => {
                    close()
                    tool.onClick()
                  }}
                  className={cx(
                    'flex min-h-[36px] w-full items-center gap-[10px] rounded-[9px] px-[8px] py-[6px] text-left text-[12.5px] leading-snug hover:bg-tile active:bg-track disabled:pointer-events-none disabled:opacity-35',
                    tool.active && !tool.label ? 'font-semibold text-brand-ink' : 'text-ink',
                  )}
                >
                  <span className="grid w-[18px] shrink-0 place-items-center">{tool.icon}</span>
                  {tool.label ?? tool.title}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
