import { addAfterEffect, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { textOn } from '../components/ui/contrast'
import { SITE, domain, isSite, type Pose, type Ref as Pick } from '../domain'
import { usePhone } from '../hooks/usePhone'
import { useStore, useTick } from '../store/useStore'
import { cam, networkScale } from './camera'
import { declutter, type Box } from './declutter'
import { Marker, type Size } from './Marker'
import { SceneHtml } from './SceneHtml'
import { Trail } from './Trail'

const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
const same = (a: Pick | null, b: Pick | null) => a?.kind === b?.kind && a?.id === b?.id

/* ---------------------------------------------------------------- */
/*  Corner brackets + floating pill                                   */
/* ---------------------------------------------------------------- */
function Highlight({ target, selected }: { target: Pick; selected: boolean }) {
  useTick()
  const size = useMemo<Size>(() => (domain().poseOf(target, pose) ? [pose.w, pose.h, pose.d] : [1, 1, 1]), [target])
  const lift = domain().liftOf?.(target) ?? 0
  return <Marker place={(out) => domain().poseOf(target, out)} size={size} outline={domain().outlineOf?.(target)} text={domain().labelOf(target)} selected={selected} lift={lift} />
}

/* ---------------------------------------------------------------- */
/*  Site name plates when zoomed out                                  */
/* ---------------------------------------------------------------- */
/** The z-index range of the site plates' Html, highest first. */
const PLATE_LAYERS: [number, number] = [20, 0]

/**
 * Sites drawn close together on a short window would cover each other's plates: lifts the farther ones clear.
 * Each is measured where it sits, less the lift it already has; one not shown (behind the camera) is left out.
 */
function liftPlates(plates: Map<string, HTMLElement>) {
  const shown: HTMLElement[] = []
  const boxes: Box[] = []
  for (const el of plates.values()) {
    const r = el.getBoundingClientRect()
    if (!r.width) {
      setLift(el, 0)
      continue
    }
    const lift = Number(el.dataset.lift ?? 0)
    shown.push(el)
    boxes.push({ left: r.left, right: r.right, top: r.top + lift, bottom: r.bottom + lift })
  }
  declutter(boxes).forEach((lift, i) => setLift(shown[i], lift))
  // The lower plates stay put and are drawn over the lines of those lifted above them.
  boxes
    .map((_, i) => i)
    .sort((a, b) => boxes[b].bottom - boxes[a].bottom)
    .forEach((i, rank) => {
      const wrap = shown[i].closest<HTMLElement>('.site-plate')
      const z = String(PLATE_LAYERS[0] - rank)
      if (wrap && wrap.style.zIndex !== z) wrap.style.zIndex = z
    })
}

function setLift(el: HTMLElement, lift: number) {
  const px = String(Math.round(lift))
  if (el.dataset.lift === px) return
  el.dataset.lift = px
  el.style.setProperty('--lift', `${px}px`)
}

/** The zoom under which the plates are live cards, and under which they are drawn at all, on a network of the size they are set for (`networkScale`). */
const [CARDS_BELOW, PILLS_BELOW] = [6.2, 10.5]

function SiteLabels() {
  useTick()
  // 0 = hidden (close in), 1 = name pill, 2 = live status card (network view)
  const [mode, setMode] = useState(0)
  /** Whether the site in view fills the room its home view was worked out for: its plate would lie over what it names, and the top bar says the same. */
  const [filled, setFilled] = useState(false)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const goToSite = useStore((s) => s.goToSite)
  const plates = useRef(new Map<string, HTMLElement>())
  const phone = usePhone()
  useFrame(() => {
    // A phone has the network's figures in its sheet, and no room for five cards over the map: names only.
    const zoom = cam.zoom / networkScale()
    const want = zoom < CARDS_BELOW && !phone ? 2 : zoom < PILLS_BELOW ? 1 : 0
    if (want !== mode) setMode(want)
    const { fits, bounds } = domain().place(active)
    const fills = !overview && !!fits && (bounds.s[0] + bounds.s[2]) * 0.7 * cam.zoom * cam.scale > 0.4 * Math.min(window.innerWidth, window.innerHeight)
    if (fills !== filled) setFilled(fills)
  })
  // After each frame is drawn, when every plate's Html has been placed for it.
  useEffect(() => addAfterEffect(() => liftPlates(plates.current)), [])
  const plate = (id: string) => (el: HTMLElement | null) => {
    if (el) plates.current.set(id, el)
    else plates.current.delete(id)
  }
  if (!mode) return null
  return (
    <>
      {domain().places.map((id) => {
        const s = domain().place(id)
        const on = !overview && id === active
        if (on && filled) return null
        return (
          <SceneHtml key={id} position={[s.origin[0] + s.labelAt[0], s.labelAt[1], s.origin[1] + s.labelAt[2]]} zIndexRange={PLATE_LAYERS} wrapperClass="site-plate">
            <SitePlate id={id} card={mode === 2} on={on} plate={plate(id)} onOpen={() => goToSite(id)} />
          </SceneHtml>
        )
      })}
    </>
  )
}

/**
 * A site's plate over the map: its name, or its live status card (`card`). A
 * pointer opens the site with it, and a screen reader reads and presses it; it
 * is no stop for Tab, as it can lie under a panel or off the window. The site
 * menu in the top bar and the keys 1 to 5 are the keyboard's way to every site.
 */
export function SitePlate({ id, card, on, plate, onOpen }: { id: string; card: boolean; on: boolean; plate?: Ref<HTMLButtonElement>; onOpen: () => void }) {
  const s = domain().place(id)
  if (card) {
    // The same words, and markup, as plates.ts measures the cards by.
    const line = domain().card(id)
    return (
      <button ref={plate} tabIndex={-1} className="site-card" onClick={onOpen}>
        <span className="site-card__head">
          {/* White or dark on the site's colour, whichever reads. */}
          <i style={{ background: s.accent, color: textOn(s.accent) }}>{id}</i>
          <b>{s.name}</b>
        </span>
        {line.pct !== undefined && (
          <span className="site-card__bar">
            <span style={{ width: `${line.pct}%` }} />
          </span>
        )}
        <span className="site-card__meta">
          {line.lines.map((words, i) => (
            <span key={i}>{words}</span>
          ))}
          {line.extra && <em>{line.extra}</em>}
        </span>
      </button>
    )
  }
  return (
    <button ref={plate} tabIndex={-1} className={`world-pill world-pill--site ${on ? 'world-pill--on' : ''}`} onClick={onOpen}>
      <b>{id}</b>
      <span>{s.name}</span>
    </button>
  )
}

/** Everything drawn on top of the world in response to hover and selection. */
export function Overlays() {
  const selection = useStore((s) => s.selection)
  const hover = useStore((s) => s.hover)
  const showHover = hover && !same(hover, selection) && !isSite(hover)
  const { Overlays: More } = domain()
  return (
    <>
      {selection && <Highlight key={`s:${selection.kind}:${selection.id}`} target={selection} selected />}
      {hover && showHover && <Highlight key={`h:${hover.kind}:${hover.id}`} target={hover} selected={false} />}
      {hover && isSite(hover) && <SiteHover id={hover.id} />}
      {selection && !isSite(selection) && <Trail key={`t:${selection.kind}:${selection.id}`} target={selection} />}
      {More && <More selection={selection} hover={hover} />}
      <SiteLabels />
    </>
  )
}

/** Hovering a building shows its name plate and a loose frame around it. */
function SiteHover({ id }: { id: string }) {
  const target = useMemo<Pick>(() => ({ kind: SITE, id }), [id])
  const zoomedOut = cam.zoom < PILLS_BELOW * networkScale()
  if (zoomedOut) return null
  return <Highlight target={target} selected={false} />
}
