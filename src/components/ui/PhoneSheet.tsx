import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { has } from '../../app/config'
import { PHONE_TOP_SHORT, SIDE_SHEET, SIDE_WIDTH_CSS, phoneSheetCss } from '../../app/layout'
import { domain, type Ref } from '../../domain'
import { t } from '../../i18n'
import { fmtInt } from '../../i18n/format'
import { useStore, type OpsTab } from '../../store/useStore'
import { cx } from './cx'
import { useCardFocus } from '../../hooks/useCardFocus'
import { markRunsOn } from '../../hooks/markRunsOn'
import { useDetail } from '../../hooks/useDetail'
import { useOps } from '../../hooks/useOps'
import { useSideSheet } from '../../hooks/usePhone'
import { useReturnFocus } from './returnFocus'
import { tabKeys } from './roving'
import { dragTo, followSelection, pullStarts, pulledClosed, rest, swipeEnd, swipeMove, swipeStart, tapTab, travelOf, type Swipe } from './sheet'

type Section = 'site' | OpsTab

/**
 * Where the sheet stands: at the foot, as wide as the screen up to 640 px, a little over half its height open; or
 * on a phone on its side (`side`), at the right beside the map, from under the top bar to the foot, as the desktop's
 * card stands, collapsing to a middle height (`rest`).
 */
const place = (side: boolean) =>
  side ? { top: PHONE_TOP_SHORT, right: SIDE_SHEET.edge, left: 'auto', bottom: 0, width: SIDE_WIDTH_CSS, maxWidth: 'none', height: 'auto' } : { height: phoneSheetCss() }

/** What was picked when the sheet last went, for the desktop's panels, and whether it had been open before that. */
let left: { selection: Ref | null; back: boolean | null } | null = null

/**
 * The phone's bottom sheet, which holds what the desktop shows in the detail
 * card, the operations panel and the shipment tracker, so the scene stays in
 * view. Collapsed, it shows its tabs (or the head of what is selected); open,
 * a little over half the screen, scrolling inside. The handle or a swipe
 * opens and collapses it; a selection opens it on its details. On a phone on
 * its side it stands at the right instead, all the way up, and works the same,
 * collapsed to a middle height that still shows the head of what it holds.
 */
export function PhoneSheet() {
  const detail = useDetail()
  const ops = useOps()
  const open = useStore((s) => s.sheet)
  const setSheet = useStore((s) => s.setSheet)
  const overview = useStore((s) => s.overview)
  const { tab, sites } = ops
  const { List, TrackerSection } = domain()
  const setTab = useStore((s) => s.setTab)
  const showDetail = has('detail')
  const showOps = has('operations')
  const side = useSideSheet()
  // The Site tab rather than one of the lists; it is the only one without the lists.
  const onSite = useStore((s) => s.onSite) || !showOps
  const head = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const back = useRef<boolean | null>(null)
  const swiped = useRef(false)
  // The drag under way, if any: one at a time.
  const swipe = useRef<Swipe | null>(null)
  const card = useRef<HTMLDivElement>(null)
  useCardFocus(useCallback(() => card.current, []))
  // The card's box: focused after a search, and marked while it runs on under its pinned action row.
  const mergeCard = useCallback((el: HTMLDivElement | null) => {
    card.current = el
    const unmark = markRunsOn(el)
    return () => {
      unmark?.()
      card.current = null
    }
  }, [])
  const sheet = useRef<HTMLElement>(null)
  useReturnFocus(useCallback(() => sheet.current, []))

  // Tabs cut off at an edge fade out there, so the strip reads as one that scrolls.
  const tablist = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ left: false, right: false })
  const measure = useCallback(() => {
    const el = tablist.current
    const left = !!el && el.scrollLeft > 1
    const right = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setFade((f) => (f.left === left && f.right === right ? f : { left, right }))
  }, [])
  // Measured again when the tabs' words or counts change, not on every tick.
  const words = [overview, ...(has('operations') ? ops.tabs.map((x) => `${x.label}${x.count}`) : [])].join('|')
  useLayoutEffect(measure, [measure, words, detail.selected])
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  const selected = showDetail && detail.selected ? detail.key : null
  // Each pick, the same thing again included, opens the sheet on it.
  const selection = useStore((s) => s.selection)
  useEffect(() => {
    // Drawn again with the pick it was left with (a tablet turned and turned back): it stands as it was left.
    const was = selection && left?.selection === selection ? left : null
    left = null
    if (was) return void (back.current = was.back)
    const next = followSelection({ open: useStore.getState().sheet, back: back.current }, selected !== null)
    back.current = next.back
    useStore.getState().setSheet(next.open)
  }, [selected, selection])
  useEffect(() => () => void (left = { selection: useStore.getState().selection, back: back.current }), [])

  // Stepping in or out is to look at the hall or the yard, so the sheet makes way.
  const inside = useStore((s) => s.inside)
  const entered = useRef(inside)
  useEffect(() => {
    if (entered.current === inside) return
    entered.current = inside
    // Unless the same step picked something at another site, whose details open instead.
    if (!useStore.getState().selection) useStore.getState().setSheet(false)
  }, [inside])

  // Whatever it shows next starts at the top.
  const current: Section = onSite ? 'site' : tab
  useEffect(() => {
    // Except where the keyboard just put the focus, other than on the details themselves, which start at the top.
    const focused = document.activeElement
    if (focused && focused !== card.current && body.current?.contains(focused) && focused.matches(':focus-visible')) return
    body.current?.scrollTo({ top: 0 })
  }, [open, selected, current])

  // Pulled down from the top of what it shows, the open sheet follows the finger, and collapses if it was pulled far enough.
  // The page's own listeners, not React's: only those may stop the browser from scrolling meanwhile.
  useEffect(() => {
    const [el, box] = [sheet.current, body.current]
    if (!el || !box || !open) return
    let from: { x: number; y: number } | null = null
    let pulling = false
    const rests = (to: boolean) => {
      el.style.transition = ''
      el.style.transform = rest(to, side)
    }
    const start = (e: TouchEvent) => {
      if (pulling) rests(true)
      pulling = false
      from = e.touches.length === 1 && box.scrollTop <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    }
    const move = (e: TouchEvent) => {
      if (!from) return
      const [dx, dy] = [e.touches[0].clientX - from.x, e.touches[0].clientY - from.y]
      if (!pulling) {
        const way = pullStarts(dy, dx)
        if (way === null) return
        // Up, or along something that scrolls sideways: the browser's.
        if (!way || !e.cancelable) return void (from = null)
        pulling = true
      }
      e.preventDefault()
      el.style.transition = 'none'
      el.style.transform = `translateY(${dragTo(true, dy, travelOf(el.offsetHeight, side))}px)`
    }
    const end = (e: TouchEvent) => {
      if (!pulling || !from) return
      const closes = e.type === 'touchend' && pulledClosed(e.changedTouches[0].clientY - from.y)
      pulling = false
      from = null
      rests(!closes)
      if (closes) useStore.getState().setSheet(false)
    }
    box.addEventListener('touchstart', start, { passive: true })
    box.addEventListener('touchmove', move, { passive: false })
    box.addEventListener('touchend', end)
    box.addEventListener('touchcancel', end)
    return () => {
      box.removeEventListener('touchstart', start)
      box.removeEventListener('touchmove', move)
      box.removeEventListener('touchend', end)
      box.removeEventListener('touchcancel', end)
    }
  }, [open, side])

  if (!showDetail && !showOps && !(has('tracker') && TrackerSection)) return null

  const tabs: { key: Section; label: string; count: number | null }[] = [
    ...(showDetail ? [{ key: 'site' as const, label: overview ? t('Network') : t('Site'), count: null }] : []),
    ...(showOps ? ops.tabs.map((x) => ({ key: x.key, label: x.label, count: x.count })) : []),
  ]
  const strip = selected === null && tabs.length > 1
  const choose = (key: Section) => {
    setSheet(tapTab(open, key === current))
    if (key === 'site') useStore.getState().showSite(true)
    else setTab(key)
  }

  // A swipe on the head, or anywhere on the sheet while it is collapsed; an open sheet's body scrolls instead.
  // The sheet follows the finger, written straight to its style rather than through a render per move; let
  // go, it settles open or collapsed (`swipeTo`), its transform the one the render gives for that.
  const startSwipe = (e: PointerEvent) => {
    const el = sheet.current
    if (!el || (open && !head.current?.contains(e.target as Node))) return
    // One finger drags; a second one on the sheet, or on the map meanwhile, is not followed.
    const s = swipeStart(swipe.current, e, open, travelOf(el.offsetHeight, side))
    if (!s) return
    swipe.current = s
    swiped.current = false
    const move = (ev: globalThis.PointerEvent) => {
      const y = swipeMove(s, ev)
      if (y === null) return
      el.style.transition = 'none'
      el.style.transform = `translateY(${y}px)`
      // What it holds comes into view as it rises, as in a sheet that is open.
      if (body.current) body.current.style.visibility = 'visible'
    }
    const settle = (to: boolean) => {
      el.style.transition = ''
      el.style.transform = rest(to, side)
      if (body.current) body.current.style.visibility = ''
    }
    const done = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', cancel)
      swipe.current = null
    }
    const cancel = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== s.id) return
      done()
      if (s.dragging) settle(useStore.getState().sheet)
    }
    const end = (up: globalThis.PointerEvent) => {
      const r = swipeEnd(s, up, useStore.getState().sheet)
      if (!r) return
      done()
      if (r.settle !== null) settle(r.settle)
      // The click that ends a drag is not also a tap on what it ended on.
      if (!r.swallow) return
      swiped.current = true
      setTimeout(() => (swiped.current = false), 0)
      if (r.set !== null) useStore.getState().setSheet(r.set)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', cancel)
  }
  const swallow = (e: MouseEvent) => {
    if (!swiped.current) return
    e.stopPropagation()
    e.preventDefault()
  }
  // A tap on the collapsed sheet, other than on one of its buttons, opens it.
  const tapClosed = (e: MouseEvent) => {
    if (!open && !(e.target as Element).closest('button')) setSheet(true)
  }

  return (
    <section
      ref={sheet}
      // As wide as the screen until 640 px leaves at least 48 px of map either side (a tablet); then 640 px, centred, as
      // bottom sheets are on a wider screen. Narrower, the slivers would only look cut. What it holds reads its width.
      className="sheet @container/sheet pointer-events-auto absolute inset-x-0 bottom-0 z-20 mx-auto flex flex-col rounded-t-[20px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] @min-[736px]:max-w-[640px]"
      style={{ ...place(side), transform: rest(open, side) }}
      data-side={side || undefined}
      onPointerDown={startSwipe}
      onClickCapture={swallow}
      onClick={tapClosed}
    >
      <div ref={head} className="shrink-0">
        {/* 36 px tall, and 8 more above the sheet's edge, where nothing else lies: a finger's 44 px, as the tabs. Its
            ring is drawn inside, round the sheet's corners: as wide as the screen, the screen's edges would cut it. */}
        <button
          data-sheet-handle
          className="relative flex h-[36px] w-full touch-none items-center justify-center rounded-t-[20px] before:absolute before:inset-x-0 before:-top-[8px] before:h-[8px] before:content-[''] focus-visible:-outline-offset-2"
          aria-expanded={open}
          aria-controls="sheet-body"
          aria-label={open ? t('Show less') : t('Show more')}
          onClick={() => setSheet(!open)}
        >
          <span className="h-[5px] w-[38px] rounded-full bg-track" />
        </button>
        {strip && (
          // Scrolls sideways when the tabs are wider than the screen; up and down is the sheet's swipe.
          <div className="border-b border-line">
          <div
            ref={tablist}
            role="tablist"
            onKeyDown={tabKeys}
            onScroll={measure}
            className="no-scrollbar inset-focus flex touch-pan-x overflow-x-auto px-[6px]"
            style={{ maskImage: fade.left || fade.right ? `linear-gradient(to right, ${fade.left ? 'transparent, #000 36px' : '#000'}, ${fade.right ? '#000 calc(100% - 36px), transparent' : '#000'})` : undefined }}
          >
            {tabs.map((item) => {
              const on = item.key === current
              return (
                <button
                  key={item.key}
                  id={`sheet-tab-${item.key}`}
                  role="tab"
                  aria-selected={on}
                  aria-controls="sheet-panel"
                  tabIndex={on ? 0 : -1}
                  onClick={(e) => {
                    choose(item.key)
                    // One cut off at the edge comes fully into view.
                    e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' })
                  }}
                  // Narrow phones (360 px is common) keep five tabs in view by closing them up, and a side sheet at its
                  // narrowest (300 px) the network's five, "Network" first.
                  className={cx('relative flex h-[44px] min-w-[48px] shrink-0 grow items-center justify-center gap-[5px] px-[9px] text-[12.5px] font-semibold whitespace-nowrap transition-colors @max-[380px]/sheet:px-[6px] @max-[320px]/sheet:px-[5px]', on ? 'text-ink' : 'text-ink-2')}
                >
                  {item.label}
                  {/* The narrowest screens keep the names whole and leave the counts to the lists. */}
                  {item.count !== null && <span className={cx('tnum text-[11px] font-semibold @max-[410px]/sheet:hidden', on ? 'text-brand-ink' : 'text-mute')}>{fmtInt(item.count)}</span>}
                  {on && <span className="absolute inset-x-[8px] bottom-0 h-[2.5px] rounded-full bg-brand" />}
                </button>
              )
            })}
          </div>
          </div>
        )}
      </div>
      <div
        id="sheet-body"
        ref={body}
        // Tabbing into the collapsed sheet opens it on what took the focus; a tap on the head's buttons does not.
        onFocus={(e) => {
          if (!open && e.target.matches(':focus-visible')) setSheet(true)
        }}
        className={cx(
          // No bottom padding here, but a spacer at the end: a card's action row pinned at the foot then meets the edge.
          // A little less room under a card's action row on a phone on its side, where every row counts (details.tsx).
          'thin-scroll relative min-h-0 flex-1 overscroll-contain px-[14px] [--foot-gap:12px] [@media(max-height:499.98px)]:[--foot-gap:8px]',
          // A card's head pins at the top padding as its rows scroll: the keyboard reaching its buttons there leaves the
          // rows where they are, as it would not with more room asked for above (the 4 px still hold their ring whole).
          strip ? 'pt-[6px]' : 'pt-[4px] scroll-pt-[4px]',
          open ? 'overflow-y-auto' : 'touch-none overflow-hidden',
          // Collapsed under the tabs there is nothing to read, so nothing half shows; on its side the head of it shows.
          !open && strip && !side && 'invisible',
        )}
      >
        {/* Its own box, so its last row ends without a rule above the tracker's. */}
        <div
          ref={mergeCard}
          id="sheet-panel"
          tabIndex={-1}
          className="outline-none"
          role={strip ? 'tabpanel' : undefined}
          aria-labelledby={strip ? `sheet-tab-${current}` : undefined}
        >
          {selected !== null || (onSite && showDetail) ? detail.body : showOps ? <List tab={tab} sites={sites} /> : null}
        </div>
        {has('tracker') && TrackerSection && <TrackerSection />}
        <div className="h-[18px]" aria-hidden />
      </div>
    </section>
  )
}
