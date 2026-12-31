import { Eye, EyeOff } from 'lucide-react'
import { useTouchScreen } from '../../../app/layout'
import { cx } from '../../../components/ui/cx'
import { Concerns } from '../../../components/ui/Concerns'
import { Header, Link, Meter, StatusLine } from '../../../components/ui/card'
import { EYEBROW, HEAD, SUB, TITLE, TUCKED_OFF } from '../../../components/ui/cardHead'
import { textOn } from '../../../components/ui/contrast'
import { Bar, Chip, Row } from '../../../components/ui/primitives'
import { DayLine } from '../../../components/ui/DayLine'
import { Spark } from '../../../components/ui/Spark'
import type { Alert, Status, Tone } from '../../../domain'
import { t } from '../../../i18n'
import { fmtInt, fmtNum, fmtPct, fmtWeekday } from '../../../i18n/format'
import { useStore } from '../../../store/useStore'
import { guestsOf } from '../../../twin/hosts'
import { partsOf, type ShadeModel } from '../../../twin/model'
import { num } from '../../../twin/expression'
import { minutesUntil } from '../../../twin/forecast'
import { usualAt } from '../../../twin/usual'
import { outlookOf, type Outlook } from '../outlook'
import { SHADES } from '../scene/crowd'
import { kpiKey } from '../../../twin/memory'
import type { PropertyModel, TypeModel } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import type { Twin } from '../twin'
import { Commands } from './commands'
import { doing, figure, kpiOf, kpiText, nameOf, placeName, say, statusOf, valueText } from '../words'
import { accentOf, lineOf, listed, measureOf, placeStatus, share, stateOf, tabsOf, thingsIn } from './reading'

/** Minutes a chart on a card looks back, and minutes a trend is drawn from. */
const LOOK_BACK = 240
const TREND_OVER = 120

/** How long until something, in words. */
const inWords = (minutes: number) => (minutes < 90 ? t('in {n} min', { n: Math.max(1, Math.round(minutes)) }) : t('in {n} h', { n: fmtNum(minutes / 60, 1) }))

/* ---------------------------------------------------------------- */
/*  One thing                                                         */
/* ---------------------------------------------------------------- */
/** What the readings say of where a figure is heading; nothing where they say nothing. */
function Forecasts({ twin, entity, name, p }: { twin: Twin; entity: Entity; name: string; p: PropertyModel }) {
  const readings = twin.series.of(`${entity.id}.${name}`, twin.state.clock, TREND_OVER)
  const said = (p.forecast ?? []).flatMap(({ reach, label }) => {
    const minutes = minutesUntil(readings, num(twin.state.value(reach, entity)))
    return minutes === null ? [] : [{ label: say(twin, label), when: inWords(minutes) }]
  })
  if (!said.length) return null
  return (
    <div className="tnum mt-[3px] text-[10.5px] leading-[1.4] text-ink-2 phone:text-[11.5px]">
      {said.map(({ label, when }) => (
        <div key={label}>{t('{what} {when} at the current rate', { what: label, when })}</div>
      ))}
    </div>
  )
}

/** How many hours ahead are put in words; the line of the day goes on for as long as its error is known. */
const TOLD_AHEAD = 2

/** What it usually is by now, and what it is likely to be. */
function Likely({ outlook: { weekday, usually, ahead }, write }: { outlook: Outlook; write: (n: number) => string }) {
  const told = ahead.slice(0, TOLD_AHEAD)
  return (
    <div className="tnum mt-[3px] text-[10.5px] leading-[1.45] text-ink-2 phone:text-[11.5px]">
      <div>{t('Usually about {value} at this hour on a {day}', { value: write(usually), day: fmtWeekday(weekday) })}</div>
      {told.map(({ hours, value, within }) => (
        <div key={hours}>{t('Likely about {value} in {hours} h, give or take {within}', { value: write(value), hours, within: write(within) })}</div>
      ))}
    </div>
  )
}

function Property({ twin, entity, type, name, p }: { twin: Twin; entity: Entity; type: TypeModel; name: string; p: PropertyModel }) {
  const value = entity.properties[name]
  const label = say(twin, p.label)
  const text = valueText(twin, p, value)
  if (p.kind === 'ref') {
    const to = twin.state.entities.get(String(value))
    return <Row label={label}>{to ? <Link to={{ kind: to.type, id: to.id }}>{nameOf(twin, to)}</Link> : text}</Row>
  }
  const outlook = outlookOf(twin, entity, name)
  if (outlook) {
    const { habit, weekday, minutes, ahead } = outlook
    const write = (n: number) => figure(n, p.decimals ?? 1, p.unit && say(twin, p.unit))
    // The twin's clock may count on past midnight.
    const midnight = twin.state.clock - minutes
    return (
      <DayLine label={label} value={text} now={minutes} reading={value as number} readings={twin.series.of(`${entity.id}.${name}`, twin.state.clock, minutes).map((r) => ({ at: r.at - midnight, value: r.value }))} usual={(at) => usualAt(habit, weekday, at)} ahead={ahead.map((a) => ({ at: minutes + a.hours * 60, value: a.value }))} write={write}>
        <Likely outlook={outlook} write={write} />
        <Forecasts twin={twin} entity={entity} name={name} p={p} />
      </DayLine>
    )
  }
  if (typeof value === 'number' && (p.chart || p.forecast)) {
    return (
      <Spark label={label} value={text} low={p.min} high={p.max} readings={twin.series.of(`${entity.id}.${name}`, twin.state.clock, LOOK_BACK)} write={(n) => figure(n, p.decimals ?? 1, p.unit && say(twin, p.unit))}>
        <Forecasts twin={twin} entity={entity} name={name} p={p} />
      </Spark>
    )
  }
  if (typeof value === 'number' && p.max !== undefined) {
    return (
      <Row label={label}>
        <span className="flex items-center gap-[8px]">
          <Bar value={share(type, name, value)} className="w-[54px]" />
          {text}
        </span>
      </Row>
    )
  }
  return <Row label={label}>{text}</Row>
}

export function EntityCard({ twin, entity }: { twin: Twin; entity: Entity }) {
  const type = twin.model.types[entity.type]
  const shown = Object.entries(type.properties ?? {}).filter(([, p]) => !p.hidden)
  const silent = twin.silentFor(entity)
  const label = say(twin, type.label)
  return (
    <>
      <Header thumb={`type:${entity.type}`} eyebrow={entity.place === null ? label : `${label} · ${placeName(twin, entity.place)}`} title={nameOf(twin, entity)} sub={silent === null ? doing(twin, entity) : t('No report for {n} min', { n: Math.round(silent) })} follow={type.speed !== undefined || type.stands !== undefined} />
      <StatusLine status={statusOf(twin, entity)}>{entity.place === null ? '' : placeName(twin, entity.place)}</StatusLine>
      <Concerns of={{ kind: entity.type, id: entity.id }} />
      {shown.map(([name, p]) => (
        <Property key={name} twin={twin} entity={entity} type={type} name={name} p={p} />
      ))}
      <Guests twin={twin} entity={entity} />
      {type.title !== undefined && nameOf(twin, entity) !== entity.id && <Row label={t('Id')}>{entity.id}</Row>}
      {twin.live && <Row label={t('Last report')}>{ago(twin.sinceReport(entity))}</Row>}
      <Commands key={entity.id} twin={twin} entity={entity} />
    </>
  )
}

/** Most of what stands at a thing that its card names. */
const NAMED = 4

/** What stands at it: who is in a room, what is on a truck. */
function Guests({ twin, entity }: { twin: Twin; entity: Entity }) {
  const guests = guestsOf(twin.state, entity)
  if (!guests.length) return null
  return (
    <Row label={t('Here now')}>
      <span className="flex flex-wrap justify-end gap-x-[8px] gap-y-[3px]">
        {guests.slice(0, NAMED).map((e) => (
          <Link key={e.id} to={{ kind: e.type, id: e.id }}>
            {nameOf(twin, e)}
          </Link>
        ))}
        {guests.length > NAMED && <span>{t('{n} more', { n: guests.length - NAMED })}</span>}
      </span>
    </Row>
  )
}

/** What the colours of the figures stand for, of the types on screen here. */
function Shades({ twin, place }: { twin: Twin; place: string }) {
  const keys = new Map<string, ShadeModel>()
  for (const [name, type] of Object.entries(twin.model.types)) {
    for (const { shade } of partsOf(type)) if (shade?.label && !keys.has(shade.label) && thingsIn(twin, name, [place]).length) keys.set(shade.label, shade)
  }
  return [...keys].map(([label, { from, to, unit, colors = SHADES }]) => (
    <div key={label} className="flex items-center gap-[8px] border-b border-line py-[7px] text-[11.5px] text-ink-2 phone:text-[12.5px]">
      <span className="min-w-0 flex-1 truncate">{say(twin, label)}</span>
      <span className="tnum">{figure(from, 0, unit)}</span>
      <span className="h-[7px] w-[72px] rounded-full" style={{ background: `linear-gradient(to right, ${colors.join(', ')})` }} aria-hidden />
      <span className="tnum">{figure(to, 0, unit)}</span>
    </div>
  ))
}

const ago = (ms: number | null) => {
  if (ms === null) return '—'
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 90 ? t('{n} s ago', { n: s }) : s < 5400 ? t('{n} min ago', { n: Math.round(s / 60) }) : t('{n} h ago', { n: Math.round(s / 3600) })
}

/* ---------------------------------------------------------------- */
/*  A place, and all of them                                          */
/* ---------------------------------------------------------------- */
function Kpis({ twin, place }: { twin: Twin; place: string | null }) {
  return (
    <>
      {(twin.model.kpis ?? []).filter((kpi) => place === null || twin.placesWith(kpi).includes(place)).map((kpi) => {
        const { text } = kpiOf(twin, kpi, place === null ? null : [place])
        return <Spark key={kpi.key} label={say(twin, kpi.label)} value={text} readings={twin.series.of(kpiKey(kpi.key, place), twin.state.clock, LOOK_BACK)} write={(n) => kpiText(twin, kpi, n)} />
      })}
    </>
  )
}

const ORDER: readonly Tone[] = ['red', 'amber', 'blue', 'green', 'grey']

/**
 * Each kind of thing there: how many, and how many in each state. Its name opens its list, a state the list of those in it,
 * and the eye leaves the kind out of the scene.
 */
function Kinds({ twin, places }: { twin: Twin; places: readonly string[] }) {
  const setTab = useStore((s) => s.setTab)
  const hidden = useStore((s) => s.hidden)
  const hide = useStore((s) => s.hide)
  const rows = tabsOf(twin, places).filter((tab) => tab.count)
  if (!rows.length) return null
  return (
    <>
      <div className="mt-[11px] pb-[3px] text-[11.5px] font-bold text-ink group-data-[short]/card:mt-[8px]">{t('What is here')}</div>
      {rows.map((tab) => {
        const states = new Map<string, { status: Status; n: number }>()
        for (const e of thingsIn(twin, tab.key, places)) {
          const name = stateOf(twin, e)
          const known = states.get(name)
          if (known) known.n++
          else states.set(name, { status: statusOf(twin, e), n: 1 })
        }
        const list = [...states].sort(([, a], [, b]) => ORDER.indexOf(a.status.tone) - ORDER.indexOf(b.status.tone))
        const off = hidden.includes(tab.key)
        const eye = off ? t('Show in the scene: {what}', { what: tab.label }) : t('Leave out of the scene: {what}', { what: tab.label })
        return (
          <div key={tab.key} className="flex min-h-[30px] items-center gap-[6px] border-b border-line py-[2px] last:border-b-0 phone:min-h-[44px] touch:min-h-[44px]">
            <button onClick={() => setTab(tab.key)} className={cx('tnum min-w-[72px] flex-1 truncate rounded-[6px] py-[4px] text-left text-[11.5px] hover:text-brand-ink phone:min-h-[44px] phone:text-[12.5px] touch:min-h-[44px]', off ? 'text-mute' : 'text-ink-2')}>
              {tab.label} <b className={cx('font-semibold', !off && 'text-ink')}>{fmtInt(tab.count!)}</b>
            </button>
            <span className="flex flex-wrap justify-end gap-x-[4px]">
              {twin.model.types[tab.key].status &&
                list.map(([name, { status, n }]) => (
                  <button key={name} onClick={() => setTab(tab.key, name)} className="grid min-h-[24px] place-items-center rounded-md hover:brightness-95 phone:min-h-[40px] touch:min-h-[40px]">
                    <Chip tone={status.tone} className="!h-[19px] !px-[6px] text-[10.5px]">
                      {status.label} {fmtInt(n)}
                    </Chip>
                  </button>
                ))}
            </span>
            <button aria-label={eye} title={eye} aria-pressed={off} onClick={() => hide(off ? hidden.filter((kind) => kind !== tab.key) : [...hidden, tab.key])} className="grid h-[24px] w-[24px] shrink-0 place-items-center rounded-[6px] text-mute hover:bg-tile hover:text-ink phone:h-[44px] phone:w-[34px] touch:h-[44px] touch:w-[34px]">
              {off ? <EyeOff size={14} strokeWidth={2} /> : <Eye size={14} strokeWidth={2} />}
            </button>
          </div>
        )
      })}
    </>
  )
}

/** The line under a place's name: what stands there. */
const contents = (twin: Twin, places: readonly string[]) =>
  tabsOf(twin, places)
    .filter((tab) => tab.count && listed(twin.model.types[tab.key]))
    .slice(0, 3)
    .map((tab) => `${tab.label} ${fmtInt(tab.count!)}`)
    .join(' · ')

export function PlaceCard({ twin, id, alerts }: { twin: Twin; id: string; alerts: readonly Alert[] }) {
  const place = twin.model.places.find((p) => p.id === id)!
  const measure = place.measure && measureOf(twin, id)
  const desk = place.desk === undefined ? undefined : twin.state.entities.get(place.desk)
  return (
    <>
      <Header thumb={`site:${id}`} eyebrow={[place.kind && say(twin, place.kind), id].filter(Boolean).join(' · ')} title={say(twin, place.name)} sub={place.address ?? contents(twin, [id])} closable={false} />
      <StatusLine status={placeStatus(twin, alerts, id)}>{lineOf(twin, id, contents(twin, [id]))}</StatusLine>
      {measure !== undefined && (
        <Meter value={measure / 100} tone="blue">
          {fmtPct(measure)} {say(twin, place.measure!.label)}
        </Meter>
      )}
      {desk && (
        <div className="pb-[8px]">
          <Commands twin={twin} entity={desk} />
        </div>
      )}
      <Kpis twin={twin} place={id} />
      <Shades twin={twin} place={id} />
      <Kinds twin={twin} places={[id]} />
    </>
  )
}

export function AllPlaces({ twin, alerts }: { twin: Twin; alerts: readonly Alert[] }) {
  const goToSite = useStore((s) => s.goToSite)
  const setHover = useStore((s) => s.setHover)
  const touch = useTouchScreen()
  const { places } = twin.model
  const ids = places.map((p) => p.id)
  return (
    <>
      <div data-card-head className={HEAD}>
        <span className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-[#303a55] text-[11px] font-bold tracking-[0.04em] text-white ${TUCKED_OFF}`}>ALL</span>
        <div className="min-w-0 flex-1 pt-[1px] leading-none">
          <div className={EYEBROW}>{t('Network · {n} sites', { n: places.length }, places.length)}</div>
          <div className={TITLE}>{say(twin, twin.model.title)}</div>
          <div className={SUB}>{t(touch ? 'Tap a site to open it' : 'Click a site to open it')}</div>
        </div>
      </div>
      <StatusLine status={placeStatus(twin, alerts, null)}>{contents(twin, ids)}</StatusLine>
      <Kpis twin={twin} place={null} />
      <div className="mt-[11px] pb-[3px] text-[11.5px] font-bold text-ink">{t('Sites')}</div>
      {places.map((p) => {
        const measure = p.measure && measureOf(twin, p.id)
        const accent = accentOf(twin, p.id)
        return (
          <button
            key={p.id}
            className="flex h-[38px] w-full items-center gap-[9px] rounded-[9px] border-b border-line px-[4px] text-left last:border-b-0 hover:bg-hover phone:h-[50px] touch:h-[44px]"
            onClick={() => goToSite(p.id)}
            onPointerEnter={() => setHover({ kind: 'site', id: p.id })}
            onPointerLeave={() => setHover(null)}
          >
            <span className="grid h-[22px] min-w-[36px] shrink-0 place-items-center rounded-[7px] px-[5px] text-[9.5px] font-bold whitespace-nowrap phone:h-[24px] phone:text-[10.5px]" style={{ background: accent, color: textOn(accent) }}>
              {p.id}
            </span>
            <span className="min-w-0 flex-1 leading-none">
              <span className="block truncate text-[11.5px] font-semibold text-ink phone:text-[12.5px]">{say(twin, p.name)}</span>
              <span className="tnum mt-[3px] block truncate text-[10px] text-mute phone:mt-[4px] phone:text-[11px]">{lineOf(twin, p.id, contents(twin, [p.id]))}</span>
            </span>
            {measure !== undefined && (
              <>
                <Bar value={measure / 100} className="w-[54px]" />
                <span className="tnum min-w-[30px] shrink-0 text-right text-[11px] font-semibold whitespace-nowrap text-ink">{fmtPct(measure)}</span>
              </>
            )}
          </button>
        )
      })}
    </>
  )
}
