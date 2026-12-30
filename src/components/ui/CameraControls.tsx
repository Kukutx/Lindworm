import { Camera, DoorOpen, Ellipsis, FlaskConical, Footprints, History, House, Keyboard, LogOut, Maximize, Minimize, Minus, Play, Plus, RotateCcw, RotateCw, Square, Sun } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { has } from '../../app/config'
import { domain } from '../../domain'
import { DESK_RIGHT, PHONE_CONTROLS_CARD, PHONE_PEEK, PHONE_TOP, PHONE_TOP_SHORT, besideSideCss, controlsOuter, phoneSheetCss, useFinePointer, useTouchScreen } from '../../app/layout'
import { useDrawnSize, useHeight } from '../../hooks/useHeight'
import { useMakeWay, usePhone, useSideSheet } from '../../hooks/usePhone'
import { usePopover } from '../../hooks/usePopover'
import { useUiScale } from '../../hooks/useUiScale'
import { t } from '../../i18n'
import { rotateBy, zoomBy } from '../../scene/camera'
import { captureScene } from '../../scene/capture'
import { showsBusy } from '../../store/busy'
import { keepsPast, toggleReplay } from '../../store/replay'
import { deskMeasured, useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { AnimatePresence, motion } from './motion'
import { TOOL, TOUCH_BUTTON, phoneToolsFit, toolsThatFit, withoutKey } from './toolbar'

function Btn({ title, onClick, active, disabled, big, row, children }: { title: string; onClick: () => void; active?: boolean; disabled?: boolean; big?: boolean; row?: boolean; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cx('grid place-items-center hover:bg-seg active:bg-track disabled:pointer-events-none disabled:opacity-35', row ? 'w-[44px]' : 'w-full', big ? 'h-[44px] rounded-[11px]' : 'h-[31px] rounded-[9px] touch:h-[44px] touch:rounded-[11px]', active ? 'text-brand-ink' : 'text-ink')}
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
    a.download = `lindworm-${where}-${stamp}.png`
    a.click()
  }
  s.toast(url ? t('Screenshot saved') : t('The scene is not ready yet'), 'green')
}

/**
 * On a phone: only zoom and the home view, sized for a finger, at the right
 * edge just above the bottom sheet. Turning is a two-finger twist there. On a
 * screen too short for their column under the panels at the top (a phone on
 * its side, a short window), they stand in a row; with no room even for that,
 * or beside the open sheet where there is none, they make way: a pinch zooms,
 * and the site menu goes to a site's home view. Beside an open side sheet they
 * stand in their column next to it, level with the KPI strip, as the desktop's
 * stand next to its card; over it collapsed, at the outer edge; on a screen too
 * short for their column, they make way.
 */
function PhoneControls() {
  const goHome = useStore((s) => s.goHome)
  const sheet = useStore((s) => s.sheet)
  const side = useSideSheet()
  const makeWay = useMakeWay('controls')
  const stripAway = useMakeWay('strip')
  // The room between what stands at the top (the KPI strip, or the top bar) and the sheet, measured; beside a side
  // sheet, between the top bar and the foot, where the hall's banner keeps to the left of them.
  const place = useRef<HTMLDivElement>(null)
  const room = useHeight(place)
  const fit = side ? (phoneToolsFit(room) === 'column' ? 'column' : 'none') : phoneToolsFit(room)
  const hidden = makeWay || fit === 'none'
  const row = fit === 'row'
  const bottom = sheet ? phoneSheetCss(10) : PHONE_PEEK + 10
  // Beside a side sheet open; over it collapsed, at the outer edge, where it leaves them room (`sideControls`).
  const outer = side && !sheet && controlsOuter(room + 8)
  const at = side ? { top: PHONE_TOP_SHORT, right: outer ? PHONE_CONTROLS_CARD.edge : besideSideCss() } : { bottom }
  return (
    <>
      <div ref={place} aria-hidden className="pointer-events-none invisible absolute right-0 w-0" style={side ? { top: PHONE_TOP_SHORT, bottom: 8 } : { top: has('kpi') && !stripAway ? PHONE_TOP : PHONE_TOP_SHORT, bottom }} />
      <motion.div
        initial={{ opacity: 0, x: 10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden={hidden || undefined}
        className={cx(
          'card pointer-events-auto absolute right-[8px] z-10 flex gap-[1px] !rounded-[14px] p-[2px] transition-[bottom,right,opacity,visibility] duration-300 ease-out',
          row ? 'h-[48px] flex-row' : 'w-[48px] flex-col',
          hidden && 'invisible opacity-0',
        )}
        style={at}
      >
        <Btn big row={row} title={t('Zoom in')} onClick={() => zoomBy(1.3)}>
          <Plus size={19} strokeWidth={2.1} />
        </Btn>
        <Btn big row={row} title={t('Zoom out')} onClick={() => zoomBy(1 / 1.3)}>
          <Minus size={19} strokeWidth={2.1} />
        </Btn>
        {row ? <span className="mx-[3px] my-[6px] w-px bg-line" /> : <Rule />}
        <Btn big row={row} title={t('Reset view')} onClick={goHome}>
          <House size={17} strokeWidth={2.1} />
        </Btn>
      </motion.div>
    </>
  )
}

/** Camera and view tools: zoom, turn, home, lens; step inside a building; tour, still, full screen. */
export function CameraControls() {
  useLang()
  return usePhone() ? <PhoneControls /> : <DeskControls />
}

interface Tool {
  key: string
  title: string
  /** Its wording in the More tools menu, where it differs from the button's title: what it does. */
  label?: string
  /** Its keyboard shortcut, as the shortcut list (ShortcutsHelp) gives it: shown at the right of its line in the menu. */
  keys?: string
  icon: ReactNode
  onClick: () => void
  active?: boolean
  disabled?: boolean
}

/** The desktop's camera controls as drawn, for the hall's framing. */
const reportTools = (w: number, h: number, fresh: boolean) => deskMeasured('tools', w, h, fresh)

function DeskControls() {
  const goHome = useStore((s) => s.goHome)
  const projection = useStore((s) => s.projection)
  const toggleProjection = useStore((s) => s.toggleProjection)
  const inside = useStore((s) => s.inside)
  const overview = useStore((s) => s.overview)
  const tour = useStore((s) => s.tour)
  const help = useStore((s) => s.help)
  const replaying = useStore((s) => s.replay !== null)
  const whatIf = useStore((s) => s.whatIf)
  const sunStudy = useStore((s) => s.sunStudy)
  const busy = useStore((s) => s.busy)
  const perspective = projection === 'perspective'
  // A touch screen's buttons are a finger's size (`touch:`), so fewer fit; a 2-in-1 can change between the two.
  const touch = useTouchScreen()
  // A mouse or trackpad suggests a keyboard too; a touch-only tablet has no use for the shortcut list.
  const keyboard = useFinePointer()
  const [fullscreen, toggleFullscreen] = useFullscreen()
  const place = useRef<HTMLDivElement>(null)
  const room = useHeight(place)
  // A hall is framed clear of the column as drawn: measured as it is drawn, with a hall stepped into at once, and again
  // as it changes (fewer tools in a shorter room); first once its room is known, so with the tools that fit there, not
  // all of them, which a hall loaded straight into on a short window would be framed for and then ease from.
  const card = useRef<HTMLDivElement>(null)
  useDrawnSize(card, room !== Infinity, inside, reportTools)

  // In groups, most used first: a short window keeps the first and folds the rest into a menu.
  const groups: Tool[][] = [
    [
      { key: 'in', title: t('Zoom in'), keys: '+', icon: <Plus size={16} strokeWidth={2.1} />, onClick: () => zoomBy(1.3) },
      { key: 'out', title: t('Zoom out'), keys: '−', icon: <Minus size={16} strokeWidth={2.1} />, onClick: () => zoomBy(1 / 1.3) },
    ],
    [
      { key: 'left', title: t('Rotate left'), keys: 'Q', icon: <RotateCcw size={14} strokeWidth={2.2} />, onClick: () => rotateBy(-Math.PI / 4) },
      { key: 'right', title: t('Rotate right'), keys: 'E', icon: <RotateCw size={14} strokeWidth={2.2} />, onClick: () => rotateBy(Math.PI / 4) },
      // H and this button are the home view: the site's yard, or inside a hall the hall as it was stepped into.
      { key: 'home', title: t('Reset view'), keys: 'H', icon: <House size={14} strokeWidth={2.2} />, onClick: goHome },
    ],
    [
      {
        key: 'lens',
        title: perspective ? t('Perspective lens — switch to isometric (P)') : t('Isometric lens — switch to perspective (P)'),
        label: perspective ? t('Switch to isometric (P)') : t('Switch to perspective (P)'),
        keys: 'P',
        icon: <LensGlyph perspective={perspective} />,
        onClick: toggleProjection,
        active: perspective,
      },
      ...(inside
        ? [{ key: 'inside', title: t('Back to the yard (I)'), keys: 'I', icon: <LogOut size={14} strokeWidth={2.2} />, onClick: () => useStore.getState().exitSite(), active: true }]
        : has('interior') && domain().interior
          ? [{ key: 'inside', title: t('Step inside this building (I)'), keys: 'I', icon: <DoorOpen size={15} strokeWidth={2.1} />, onClick: () => useStore.getState().enterSite(useStore.getState().activeSite), disabled: overview || !domain().interior?.has(useStore.getState().activeSite) }]
          : []),
    ],
    [
      ...(keepsPast() ? [{ key: 'replay', title: replaying ? t('Back to now (R)') : t('Replay the past (R)'), keys: 'R', icon: <History size={15} strokeWidth={2.1} />, onClick: toggleReplay, active: replaying }] : []),
      ...(has('whatIf') && has('detail') && domain().projector
        ? [{ key: 'whatif', title: t('What if (W)'), keys: 'W', icon: <FlaskConical size={14} strokeWidth={2.1} />, onClick: () => useStore.getState().setWhatIf(!whatIf), active: whatIf, disabled: replaying }]
        : []),
      ...(showsBusy() ? [{ key: 'busy', title: t('Where it has been busy (B)'), keys: 'B', icon: <Footprints size={14} strokeWidth={2.1} />, onClick: () => useStore.getState().setBusy(!busy), active: busy, disabled: !!inside }] : []),
      ...(has('sun') && has('detail') && domain().sun
        ? [{ key: 'sun', title: t('Sun and shade (S)'), keys: 'S', icon: <Sun size={15} strokeWidth={2.1} />, onClick: () => useStore.getState().setSunStudy(!sunStudy), active: sunStudy, disabled: !!inside }]
        : []),
    ],
    [
      ...(has('tour')
        ? [{ key: 'tour', title: tour ? t('Stop the tour (T)') : t('Tour every site (T)'), keys: 'T', icon: tour ? <Square size={12} strokeWidth={2.6} fill="currentColor" /> : <Play size={13} strokeWidth={2.4} />, onClick: () => useStore.getState().setTour(!tour), active: tour }]
        : []),
      ...(has('capture')
        ? [
            { key: 'still', title: t('Save a screenshot'), icon: <Camera size={14} strokeWidth={2.1} />, onClick: still },
            { key: 'full', title: fullscreen ? t('Leave full screen') : t('Full screen'), icon: fullscreen ? <Minimize size={14} strokeWidth={2.2} /> : <Maximize size={14} strokeWidth={2.2} />, onClick: toggleFullscreen, active: fullscreen },
          ]
        : []),
    ],
    keyboard ? [{ key: 'keys', title: t('Keyboard shortcuts (?)'), keys: '?', icon: <Keyboard size={15} strokeWidth={2} />, onClick: () => useStore.setState({ help: !help }), active: help }] : [],
  ].filter((group) => group.length)

  const shown = toolsThatFit(
    groups.map((group) => group.length),
    room,
    touch ? TOUCH_BUTTON : TOOL.button,
  )
  const rest = groups.flat().slice(shown)
  let left = shown

  return (
    // Beside the card, 10 px from it; without one, at the edge where the card would be, over the operations
    // panel. The column ends above that panel; what does not fit goes into a menu at its foot, which opens over
    // the panels beside it.
    <div
      ref={place}
      className="pointer-events-none absolute bottom-[max(var(--ops-room,16px),var(--tracker-room,16px))] z-20 w-[37px] touch:w-[50px]"
      style={{ top: DESK_RIGHT.top, right: DESK_RIGHT.edge + (has('detail') ? DESK_RIGHT.card + DESK_RIGHT.gap : 0) }}
    >
      <motion.div
        ref={card}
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
        className={cx('grid h-[31px] w-full place-items-center rounded-[9px] hover:bg-seg active:bg-track touch:h-[44px] touch:rounded-[11px]', open ? 'bg-seg text-brand-ink' : 'text-ink')}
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
                  aria-keyshortcuts={tool.keys && /^[A-Z?]$/.test(tool.keys) ? tool.keys : undefined}
                  aria-pressed={tool.label ? undefined : tool.active}
                  disabled={tool.disabled}
                  onClick={() => {
                    close()
                    tool.onClick()
                  }}
                  className={cx(
                    'flex min-h-[36px] w-full items-center gap-[10px] rounded-[9px] px-[8px] py-[6px] text-left text-[12.5px] leading-snug hover:bg-tile active:bg-track disabled:pointer-events-none disabled:opacity-35 touch:min-h-[44px]',
                    tool.active && !tool.label ? 'font-semibold text-brand-ink' : 'text-ink',
                  )}
                >
                  <span className="grid w-[18px] shrink-0 place-items-center">{tool.icon}</span>
                  {/* The key at the right, as menus have it, rather than in brackets after the name. */}
                  <span className="min-w-0 flex-1">{withoutKey(tool.label ?? tool.title)}</span>
                  {tool.keys && (
                    <kbd className="tnum shrink-0 pl-[8px] font-sans text-[11.5px] font-medium text-mute" aria-hidden>
                      {tool.keys}
                    </kbd>
                  )}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
