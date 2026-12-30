import { X } from 'lucide-react'
import { Line, NamedLine, Progress } from '../../../components/ui/ListRow'
import type { Tone } from '../../../domain'
import { useSideSheet } from '../../../hooks/usePhone'
import { t } from '../../../i18n'
import { fmtInt } from '../../../i18n/format'
import { useStore } from '../../../store/useStore'
import type { TypeModel } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import type { Twin } from '../twin'
import { nameOf, placeName, refOf, say, statusOf, valueText } from '../words'
import { columnsOf, share, stateOf, thingsIn } from './reading'

/** Most rows a list draws: past it, those that need someone come first and the search finds the rest. */
const ROWS = 80
const FIRST: Record<Tone, number> = { red: 0, amber: 1, blue: 2, green: 3, grey: 4 }

export function ModelList({ twin, tab, sites }: { twin: Twin; tab: string; sites: readonly string[] }) {
  const stack = useSideSheet()
  const type = twin.state.typeOf(tab)
  // Of the list it was asked of: another may stand in for it, where a site has none of its things.
  const only = useStore((s) => (s.tab === tab ? s.only : null))
  if (!type) return null
  const several = sites.length > 1
  let things = thingsIn(twin, tab, sites)
  if (only !== null) things = things.filter((e) => stateOf(twin, e) === only)
  const over = things.length - ROWS
  if (over > 0) things = things.map((e) => ({ e, rank: FIRST[statusOf(twin, e).tone] })).sort((a, b) => a.rank - b.rank).slice(0, ROWS).map(({ e }) => e)
  const narrowed = only !== null && <Narrowed twin={twin} type={type} only={only} n={things.length} />
  if (!things.length) return <>{narrowed}<div className="grid h-[64px] place-items-center text-[11.5px] text-mute phone:text-[12.5px]">{t('None here')}</div></>
  // The figure with a scale stands at the row's end; the others are its words.
  const columns = columnsOf(type)
  const scaled = columns.find((key) => type.properties?.[key]?.max !== undefined)
  const words = columns.filter((key) => key !== scaled)
  const text = (e: Entity, key: string) => valueText(twin, type.properties![key], e.properties[key])
  return (
    <>
      {narrowed}
      {things.map((e) => {
        const where = several && e.place !== null ? placeName(twin, e.place) : undefined
        // Under a name, a number with no unit says what it is of.
        const bare = (key: string) => type.title !== undefined && typeof e.properties[key] === 'number' && !type.properties![key].unit
        const says = words.map((key) => (bare(key) ? `${say(twin, type.properties![key].label)} ${text(e, key)}` : text(e, key)))
        const tail = scaled && typeof e.properties[scaled] === 'number' ? <Progress value={share(type, scaled, e.properties[scaled])} text={text(e, scaled)} stack={stack} /> : null
        if (type.title) return <NamedLine key={e.id} to={refOf(e)} name={nameOf(twin, e)} text={[where, ...says].filter(Boolean).join(' · ')} status={type.status ? statusOf(twin, e) : null} tail={tail} />
        return (
          <Line key={e.id} to={refOf(e)} head={nameOf(twin, e)} sub={where} status={statusOf(twin, e)} stack={stack} tail={tail}>
            <span className="truncate text-ink">{says.join(' · ')}</span>
          </Line>
        )
      })}
      {over > 0 && <div className="grid h-[34px] place-items-center text-[11px] text-mute phone:text-[12px]">{t('{n} more: find one by its id in the search', { n: over })}</div>}
    </>
  )
}

/** Over a list that shows those in one state only: which, how many, and the way back to them all. */
function Narrowed({ twin, type, only, n }: { twin: Twin; type: TypeModel; only: string; n: number }) {
  const setTab = useStore((s) => s.setTab)
  const tab = useStore((s) => s.tab)
  const state = type.status?.states[only]
  return (
    <button onClick={() => setTab(tab)} className="flex h-[28px] w-full shrink-0 items-center gap-[6px] border-b border-line pr-[2px] pl-[6px] text-left text-[11px] text-ink-2 hover:bg-hover phone:h-[44px] phone:text-[12px] touch:h-[44px]">
      <span className="min-w-0 flex-1 truncate">
        <b className="font-semibold text-ink">{state ? say(twin, state.label) : t('No data')}</b> {fmtInt(n)}
      </span>
      {t('Show all')}
      <X size={13} strokeWidth={2.3} aria-hidden />
    </button>
  )
}
