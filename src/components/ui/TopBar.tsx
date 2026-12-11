import { AnimatePresence, motion } from 'framer-motion'
import { BatteryCharging, ChevronDown, ChevronRight, Container, Forklift, MapPin, Moon, Package, Search, Sun, Truck, Warehouse, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { SITES, SITE_ORDER } from '../../data/sites'
import { config, has } from '../../app/config'
import { usePhone, useSideSheet } from '../../hooks/usePhone'
import { usePopover } from '../../hooks/usePopover'
import { languages, t, type Lang } from '../../i18n'
import { searchWorld, type Hit } from '../../sim/search'
import { totalOf } from '../../sim/trend'
import { fmtPct, siteLine, siteOf, siteStats, trucksLine } from '../../sim/view'
import { useLang, useStore, useTick } from '../../store/useStore'
import type { EntityKind, SiteId } from '../../types'
import { Avatar, Logo } from './icons'
import { MoreMenu } from './MoreMenu'
import { Notifications } from './Notifications'
import { LIGHT_TEXT, mix, textOn } from './contrast'
import { cx } from './cx'
import { Bar } from './primitives'
import { escapeStep, moveFocus } from './roving'
import { SimClock } from './SimClock'

export function TopBar() {
  useLang()
  const phone = usePhone()
  if (phone) return <PhoneBar />
  return (
    <header className="pointer-events-auto absolute inset-x-0 top-0 z-30 top-bar flex h-16 items-center border-b border-edge pr-[30px] pl-[48px] @max-[930px]:pr-[16px] @max-[930px]:pl-[20px] shadow-[0_1px_0_rgb(26_40_92/0.04),0_6px_22px_-12px_rgb(31_50_120/0.28)]">
      <div className="flex w-[222px] shrink-0 items-center gap-[11px] @max-[1100px]:w-auto @max-[1100px]:pr-[22px] @max-[930px]:pr-[14px]">
        <Logo size={27} />
        {/* A narrow window keeps the logo; the name gives its room to search. */}
        <span className="truncate text-[19px] font-semibold tracking-[-0.02em] text-ink @max-[930px]:hidden">{config.brand.name}</span>
      </div>
      {has('search') ? <GlobalSearch /> : <span className="flex-1" />}
      <div className="ml-auto flex shrink-0 items-center pl-[14px]">
        <SiteSelector />
        <SimClock />
        <LangToggle />
        <ThemeToggle />
        {has('notifications') && <Notifications />}
        {/* Narrower than 1300 px, and on a touch screen, the clock's speed, the language, the theme and who is
            signed in move into a menu, as on a phone, whose controls are a finger's size. */}
        <div className="ml-[6px] hidden @max-[1300px]:block touch:block">
          <MoreMenu desk />
        </div>
        {has('account') && config.user && (
          <>
            <span className="mx-[14px] h-7 w-px bg-line @max-[1300px]:hidden touch:hidden" />
            {/* Who is signed in, shown, not a menu: there is nothing behind it to open. */}
            <div className="flex items-center gap-[10px] py-1 pr-1 pl-1 @max-[1300px]:hidden touch:hidden" title={config.user.name}>
              <Avatar size={36} />
              {/* Without room for it, the name is still read out, and shown on pointing at the picture. */}
              <span className="w-[118px] leading-tight @max-[1440px]:sr-only">
                <span className="block truncate text-[13px] font-semibold text-ink">{config.user.name}</span>
                {/* The built-in role is ours to translate; a deployment's own is shown as given. */}
                {config.user.role && <span className="block truncate text-[11px] text-mute">{config.user.role === 'Operations Manager' ? t('Operations Manager') : config.user.role}</span>}
              </span>
            </div>
          </>
        )}
      </div>
    </header>
  )
}

/** A square icon button in the phone's top bar, big enough for a finger. */
function BarButton({ label, onClick, children, ref }: { label: string; onClick: () => void; children: ReactNode; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={ref} className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-[12px] text-ink-2 hover:bg-tile active:bg-tile" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  )
}

/**
 * The top bar on a phone: the mark, the site picker, then search, the bell and
 * a More menu for what does not fit. Search opens as a field across the bar.
 */
function PhoneBar() {
  const [searching, setSearching] = useState(false)
  const side = useSideSheet()
  // Closed with its button or Esc, the focus goes back to the Search button, not to the page.
  const searchButton = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  const closeSearch = (back: boolean) => {
    refocus.current = back
    setSearching(false)
  }
  useEffect(() => {
    if (searching || !refocus.current) return
    refocus.current = false
    searchButton.current?.focus()
  }, [searching])

  // "/" opens the search here too, for a phone or tablet with a keyboard.
  useEffect(() => {
    if (!has('search')) return
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.key !== '/' || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable))) return
      e.preventDefault()
      setSearching(true)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  return (
    <header className="pointer-events-auto absolute inset-x-0 top-0 z-30 top-bar h-[56px] border-b border-edge shadow-[0_1px_0_rgb(26_40_92/0.04),0_6px_22px_-12px_rgb(31_50_120/0.28)]">
      {/* On a wide screen the bar's row is the sheet's width, centred over it (PhoneSheet), and its menus span the row;
          beside a side sheet it spans the screen, its menus 8 px in from either edge, as the KPI strip and the sheet. */}
      <div className={cx('relative mx-auto flex h-full items-center gap-[2px] px-[6px]', !side && '@min-[736px]:max-w-[640px]')}>
        {searching ? (
          <>
            <GlobalSearch phone onClose={closeSearch} />
            <BarButton label={t('Close search')} onClick={() => closeSearch(true)}>
              <X size={20} strokeWidth={2} />
            </BarButton>
          </>
        ) : (
          <>
            {/* Below 340 px the mark gives its room to the site's line ("78% full · 1 docked" at 125 % text); the name stays for screen readers. */}
            <span className="grid h-[44px] w-[36px] shrink-0 place-items-center @max-[360px]:w-[32px] @max-[339px]:hidden" aria-hidden="true">
              <Logo size={26} />
            </span>
            <span className="sr-only">{config.brand.name}</span>
            <SiteSelector phone />
            {has('search') && (
              <BarButton ref={searchButton} label={t('Search')} onClick={() => setSearching(true)}>
                <Search size={20} strokeWidth={2} />
              </BarButton>
            )}
            {has('notifications') && <Notifications phone />}
            <MoreMenu />
          </>
        )}
      </div>
    </header>
  )
}

/** EN / 中文 switch. */
function LangToggle() {
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  // Every language the deployment has, built in or added.
  const options = languages().map((l): [Lang, string, string] => [l.code, l.label, l.locale])
  return (
    <div className="ml-[10px] flex h-[28px] items-center rounded-full bg-seg p-[2px] @max-[1300px]:hidden touch:hidden" role="group" aria-label={t('Language')}>
      {options.map(([code, label, locale]) => (
        <button
          key={code}
          // Which one is on, for a screen reader too; each name in its own language, so it is read in that voice.
          aria-pressed={lang === code}
          lang={locale}
          onClick={() => setLang(code)}
          className={cx('h-[24px] rounded-full px-[8px] text-[10.5px] font-semibold transition-colors', lang === code ? 'bg-raised text-brand-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Day / night. Follows the system setting until it is clicked. */
function ThemeToggle() {
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const dark = theme === 'dark'
  const title = dark ? t('Switch to the light theme') : t('Switch to the dark theme')
  return (
    <button className="ml-[8px] grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-tile @max-[1300px]:hidden touch:hidden" title={title} aria-label={title} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun size={17} strokeWidth={1.9} /> : <Moon size={17} strokeWidth={1.9} />}
    </button>
  )
}

/* ---------------------------------------------------------------- */
/*  Site selector                                                     */
/* ---------------------------------------------------------------- */
/** The alpha of a site chip's colour at the far end of its gradient: a light fade, so that its code reads on the whole chip. */
const CHIP_FADE = 0xf0

/** A site's code on the site's colour, or the network's. */
export function SiteChip({ id, big, className }: { id: SiteId | 'ALL'; big?: boolean; className?: string }) {
  const color = id === 'ALL' ? '#303a55' : SITES[id].accent
  return (
    <span
      // At least the width of "WH-01"; a longer id widens it rather than wrapping.
      className={cx('grid min-w-[38px] shrink-0 place-items-center rounded-[8px] px-[4px] font-bold tracking-[0.01em] whitespace-nowrap', big ? 'h-[32px] text-[10.5px]' : 'h-[26px] text-[10.5px]', className)}
      style={{
        background: `linear-gradient(160deg, ${color}, ${color}${CHIP_FADE.toString(16)})`,
        // White or dark, whichever reads on the chip's lighter end, where it fades into a white surface.
        color: textOn(mix(color, LIGHT_TEXT, CHIP_FADE / 255)),
        boxShadow: `0 2px 6px -2px ${color}99`,
      }}
    >
      {id}
    </span>
  )
}

/**
 * The site in view and the list to change it. On a `phone` it is one button, and the list spans the bar.
 * Opened, the focus is on the site in view; the arrow keys, Home and End move through the list.
 */
function SiteSelector({ phone = false }: { phone?: boolean }) {
  useTick()
  const { open, setOpen, close, root, trigger, panel, onBlur } = usePopover()
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const goToSite = useStore((s) => s.goToSite)
  const goOverview = useStore((s) => s.goOverview)
  const stats = siteStats(active)

  // After the menu took the focus (usePopover's effect runs first), the current choice takes it.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
  }, [open, panel])

  const ring = open ? 'border-brand/50 shadow-[0_0_0_3px_rgb(47_92_234/0.12)]' : 'border-line-2'
  const current = (
    <>
      {/* On narrow phones (360 px is common) the site's name has the room; its code is in the list. */}
      <SiteChip id={overview ? 'ALL' : active} className={phone ? '@max-[380px]:hidden' : undefined} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[12.5px] font-semibold text-ink">{overview ? t('Network overview') : stats.site.name}</span>
        <span className="tnum block truncate text-[10.5px] text-mute">
          {overview
            ? t('{n} sites · {d} docked', { n: SITE_ORDER.length, d: totalOf(SITE_ORDER)!.onSite }, SITE_ORDER.length)
            : siteLine(stats.pct, stats.docked)}
        </span>
      </span>
    </>
  )

  return (
    // On a phone the list is placed against the bar, not this button.
    <div ref={root} className={phone ? 'min-w-0 flex-1' : 'relative'} onBlur={onBlur}>
      {phone ? (
        <button
          ref={trigger}
          className={cx('flex h-[44px] w-full min-w-0 items-center gap-[8px] rounded-[12px] border bg-card pr-[9px] pl-[5px] text-left transition-colors @max-[360px]:gap-[6px] @max-[360px]:pl-[8px]', ring)}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="site-menu"
        >
          {/* Named by what it shows, so that the words on it reach it by voice too (WCAG 2.5.3), after what it is for. */}
          <span className="sr-only">{`${t('Choose site')} · `}</span>
          {current}
          <ChevronDown size={16} strokeWidth={2.2} className={cx('shrink-0 text-ink-2 transition-transform duration-200', open && 'rotate-180')} />
        </button>
      ) : (
        <div className={cx('flex h-[42px] w-[272px] items-stretch rounded-[12px] border bg-card transition-colors touch:h-[44px]', ring)}>
          <button className="flex min-w-0 flex-1 items-center gap-[9px] rounded-l-[12px] pr-2 pl-[6px] text-left hover:bg-hover" onClick={() => (overview ? goOverview() : goToSite(active))}>
            {current}
            <ChevronRight size={14} strokeWidth={2.2} className="shrink-0 text-faint" />
          </button>
          <button
            ref={trigger}
            className="grid w-[34px] place-items-center rounded-r-[12px] border-l border-line-2 text-ink-2 hover:bg-hover touch:w-[44px]"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={t('Choose site')}
          >
            <ChevronDown size={15} strokeWidth={2.2} className={cx('transition-transform duration-200', open && 'rotate-180')} />
          </button>
        </div>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            ref={panel}
            id="site-menu"
            role="dialog"
            tabIndex={-1}
            aria-label={t('Choose site')}
            onKeyDown={(e) => moveFocus(e, 'button')}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={cx('absolute origin-top rounded-[16px] pop p-[6px] shadow-pop outline-none', phone ? 'thin-scroll inset-x-[8px] top-[calc(100%+6px)] max-h-[calc(100dvh_-_80px)] overflow-y-auto' : 'top-[52px] left-0 w-[286px]')}
          >
            <button
              className={cx('flex w-full items-center gap-[10px] rounded-[11px] p-[7px] text-left', overview ? 'bg-brand-50 ring-1 ring-brand/25' : 'hover:bg-hover')}
              aria-current={overview}
              onClick={() => {
                goOverview()
                close()
              }}
            >
              <SiteChip id="ALL" big />
              <span className="leading-tight">
                <span className="block text-[12.5px] font-semibold text-ink">{t('Network overview')}</span>
                <span className="block text-[10.5px] text-mute">{t('Zoom out to all {n} sites', { n: SITE_ORDER.length }, SITE_ORDER.length)}</span>
              </span>
            </button>
            {SITE_ORDER.map((id) => {
              const s = siteStats(id)
              const on = !overview && id === active
              return (
                <button
                  key={id}
                  className={cx('mt-[2px] flex w-full items-center gap-[10px] rounded-[11px] p-[7px] text-left', on ? 'bg-brand-50 ring-1 ring-brand/25' : 'hover:bg-hover')}
                  aria-current={on}
                  onClick={() => {
                    goToSite(id)
                    close()
                  }}
                >
                  <SiteChip id={id} big />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="flex items-baseline justify-between">
                      <span className="truncate text-[12.5px] font-semibold text-ink">{s.site.name}</span>
                      <span className="tnum text-[11.5px] font-semibold text-ink">{fmtPct(s.pct)}</span>
                    </span>
                    <span className="mt-[5px] flex items-center gap-2">
                      <Bar value={s.pct / 100} className="w-[58px]" />
                      <span className="tnum ml-auto text-[10.5px] text-mute">
                        {trucksLine(s.docked, s.onTheWay)}
                      </span>
                    </span>
                  </span>
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------------------------------------------------------------- */
/*  Global search                                                     */
/* ---------------------------------------------------------------- */
/** Each kind of result's mark, so the row can give its room to the name and the site. */
const KIND_ICON: Record<EntityKind, LucideIcon> = { site: MapPin, truck: Truck, forklift: Forklift, pallet: Package, dock: Warehouse, charger: BatteryCharging, container: Container }

/** What kind of thing a result is, in the interface language. */
const kindLabel = (kind: EntityKind) => {
  switch (kind) {
    case 'site':
      return t('Site')
    case 'truck':
      return t('Truck')
    case 'forklift':
      return t('Forklift')
    case 'pallet':
      return t('Pallet')
    case 'dock':
      return t('Dock')
    case 'charger':
      return t('Charger')
    case 'container':
      return t('Container')
  }
}

/**
 * The search field and its results. On a `phone` it fills the bar while open,
 * the results span the bar, and it closes (`onClose`) once done with.
 */
function GlobalSearch({ phone = false, onClose }: { phone?: boolean; onClose?: (back: boolean) => void }) {
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState(false)
  const [cursor, setCursor] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const select = useStore((s) => s.select)
  // Not memoised: the results are worded in the current language and the world keeps moving.
  const hits = searchWorld(q)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== input.current) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  // Chosen with the keyboard, focus follows to the card that opens; a pointer leaves focus alone, so no ring shows.
  const choose = (hit: Hit, keyboard = false) => {
    select(hit.ref)
    if (keyboard) useStore.setState((s) => ({ cardFocus: s.cardFocus + 1 }))
    setQ('')
    input.current?.blur()
    onClose?.(false)
  }

  return (
    // On a phone the results are placed against the bar, not this field.
    <div
      ref={wrap}
      className={phone ? 'min-w-0 flex-1' : 'relative min-w-[150px] max-w-[405px] flex-1'}
      // The field and its results are one place: focus moving between them keeps the results open.
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        const next = e.relatedTarget
        if (next && e.currentTarget.contains(next)) return
        // On a phone, leaving the search is done with it: a tap on the scene closes it; moving on
        // to the bar's own Close button does not.
        const inBar = !!next && !!e.currentTarget.closest('header')?.contains(next)
        setTimeout(() => {
          if (wrap.current?.contains(document.activeElement)) return
          setFocus(false)
          if (phone && !inBar) onClose?.(false)
        }, 120)
      }}
    >
      <label className={cx('flex w-full items-center gap-[10px] border bg-card pr-[9px] pl-[14px] transition-shadow', phone ? 'h-[44px] rounded-[12px]' : 'h-[38px] rounded-[11px] touch:h-[44px]', focus ? 'border-brand/50 shadow-[0_0_0_3px_rgb(47_92_234/0.12)]' : 'border-line-2')}>
        <Search size={15} strokeWidth={2.2} className="shrink-0 text-ink-2" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setCursor(0)
          }}
          autoFocus={phone}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setCursor((c) => Math.min(hits.length - 1, c + 1))
            else if (e.key === 'ArrowUp') setCursor((c) => Math.max(0, c - 1))
            else if (e.key === 'Enter' && hits[cursor]) choose(hits[cursor], true)
            else if (e.key === 'Escape') {
              const step = escapeStep(q)
              if (step === 'clear') {
                setQ('')
                setCursor(0)
              } else if (phone) onClose?.(true)
              else input.current?.blur()
            }
          }}
          // Short enough for the bar at every width; the full list is the field's name.
          placeholder={t('Search sites, trucks…')}
          aria-label={t('Search sites, trucks, forklifts, pallets and shipments')}
          // 16 px on a phone: a smaller field makes a phone's browser zoom in on it.
          className={cx('min-w-0 flex-1 bg-transparent text-ellipsis text-ink outline-none select-text placeholder:text-mute', phone ? 'text-[16px]' : 'text-[12.5px]')}
          spellCheck={false}
          enterKeyHint={phone ? 'search' : undefined}
        />
        {!phone && <kbd className="grid h-[20px] w-[20px] place-items-center rounded-[6px] border border-line-2 font-sans text-[11px] text-mute">/</kbd>}
      </label>
      <AnimatePresence>
        {focus && q.trim() !== '' && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className={cx('absolute rounded-[14px] pop p-[5px] shadow-pop', phone ? 'inset-x-[8px] top-[calc(100%+6px)]' : 'top-[46px] left-0 w-[405px]')}
          >
            <SearchResults q={q} hits={hits} cursor={cursor} onChoose={choose} onCursor={setCursor} />
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The rows under the search box, or a line saying nothing matched. */
export function SearchResults({ q, hits, cursor, onChoose, onCursor }: { q: string; hits: Hit[]; cursor: number; onChoose: (hit: Hit, keyboard?: boolean) => void; onCursor: (i: number) => void }) {
  if (!hits.length) {
    return (
      <li role="status" className="flex h-[34px] items-center px-[9px] text-[11.5px] text-mute phone:h-[44px] phone:text-[12.5px] touch:h-[44px]">
        {t('No results for “{q}”', { q: q.trim() })}
      </li>
    )
  }
  return hits.map((h, i) => {
    const Icon = KIND_ICON[h.ref.kind]
    // The site at the right of every row, a truck's too; a site's own row is the site.
    const site = h.ref.kind === 'site' ? undefined : siteOf(h.ref)
    const text = site ? withoutSite(h.text, site) : h.text
    return (
    <li key={`${h.ref.kind}:${h.ref.id}`}>
      <button
        className={cx('flex h-[34px] w-full items-center gap-[9px] rounded-[9px] px-[9px] text-left phone:h-[44px] phone:gap-[10px] touch:h-[44px]', i === cursor ? 'bg-brand-50' : 'hover:bg-hover')}
        onPointerDown={(e) => {
          e.preventDefault()
          onChoose(h)
        }}
        // Reached with Tab, Enter or Space opens it too (a pointer's click was handled on the way down).
        onClick={(e) => {
          if (e.detail === 0) onChoose(h, true)
        }}
        onPointerEnter={() => onCursor(i)}
      >
        <span className="grid w-[16px] shrink-0 place-items-center text-brand-ink" title={kindLabel(h.ref.kind)}>
          <Icon size={15} strokeWidth={2} aria-hidden />
          <span className="sr-only">{kindLabel(h.ref.kind)}</span>
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-ink phone:text-[13px]">{h.code}</span>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-mute phone:text-[12px]">{text}</span>
        {site && <span className="tnum shrink-0 text-[10.5px] font-semibold text-ink-2 phone:text-[11px]">{site}</span>}
      </button>
    </li>
    )
  })
}

/** A result's words without the site at their end, which its row shows at the right. */
const withoutSite = (text: string, site: string) => (text === site ? '' : text.endsWith(` · ${site}`) ? text.slice(0, -(site.length + 3)) : text)
