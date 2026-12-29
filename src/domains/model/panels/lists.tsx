import { Line, Progress } from '../../../components/ui/ListRow'
import type { Tone } from '../../../domain'
import { useSideSheet } from '../../../hooks/usePhone'
import { t } from '../../../i18n'
import type { Entity } from '../../../twin/state'
import type { Twin } from '../twin'
import { placeName, refOf, statusOf, valueText } from '../words'
import { columnsOf, share, thingsIn } from './reading'

/** Most rows a list draws: past it, those that need someone come first and the search finds the rest. */
const ROWS = 80
const FIRST: Record<Tone, number> = { red: 0, amber: 1, blue: 2, green: 3, grey: 4 }

export function ModelList({ twin, tab, sites }: { twin: Twin; tab: string; sites: readonly string[] }) {
  const stack = useSideSheet()
  const type = twin.state.typeOf(tab)
  if (!type) return null
  const several = sites.length > 1
  let things = thingsIn(twin, tab, sites)
  const over = things.length - ROWS
  if (over > 0) things = things.map((e) => ({ e, rank: FIRST[statusOf(twin, e).tone] })).sort((a, b) => a.rank - b.rank).slice(0, ROWS).map(({ e }) => e)
  if (!things.length) return <div className="grid h-[64px] place-items-center text-[11.5px] text-mute phone:text-[12.5px]">{t('None here')}</div>
  // The figure with a scale stands at the row's end; the others are its words.
  const columns = columnsOf(type)
  const scaled = columns.find((key) => type.properties?.[key]?.max !== undefined)
  const words = columns.filter((key) => key !== scaled)
  const text = (e: Entity, key: string) => valueText(twin, type.properties![key], e.properties[key])
  return (
    <>
      {things.map((e) => (
        <Line
          key={e.id}
          to={refOf(e)}
          head={e.id}
          sub={several && e.place !== null ? placeName(twin, e.place) : undefined}
          status={statusOf(twin, e)}
          stack={stack}
          tail={scaled && typeof e.properties[scaled] === 'number' ? <Progress value={share(type, scaled, e.properties[scaled])} text={text(e, scaled)} stack={stack} /> : null}
        >
          <span className="truncate text-ink">{words.map((key) => text(e, key)).join(' · ')}</span>
        </Line>
      ))}
      {over > 0 && <div className="grid h-[34px] place-items-center text-[11px] text-mute phone:text-[12px]">{t('{n} more: find one by its id in the search', { n: over })}</div>}
    </>
  )
}
