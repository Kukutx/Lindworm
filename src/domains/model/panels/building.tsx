import { Sun } from 'lucide-react'
import { has } from '../../../app/config'
import { Header, StatusLine } from '../../../components/ui/card'
import { Row } from '../../../components/ui/primitives'
import { t } from '../../../i18n'
import { fmtInt, fmtNum } from '../../../i18n/format'
import { useSun } from '../../../store/sunStudy'
import { useStore } from '../../../store/useStore'
import { boxOf } from '../../../twin/outline'
import { areaOf } from '../../../twin/town'
import { BUILDING, buildingName, heightText, type Around } from '../surroundings'

const STOREY = 3.2

/** The card of a building of the town around: what the map says of it, and how sure that is. */
export function BuildingCard({ around, id }: { around: Around; id: string }) {
  const building = around.building({ kind: BUILDING, id })!
  const { town } = around.now!
  const { height, foot, known, outline, holes, kind } = building
  const ground = areaOf(outline) - holes.reduce((sum, hole) => sum + areaOf(hole), 0)
  const storeys = Math.max(1, Math.round((height - foot) / STOREY))
  const sun = () => {
    const [x, z] = boxOf(outline).middle
    const { trial } = useSun.getState()
    useStore.getState().setSunStudy(true)
    useSun.setState({ trial, point: [x, height + 0.1, z] })
  }
  return (
    <>
      <Header thumb={`${BUILDING}:${id}`} eyebrow={town.title} title={buildingName(building)} sub={heightText(building)} />
      <StatusLine status={known === 'measured' ? { label: t('Height measured'), tone: 'green' } : known === 'storeys' ? { label: t('Height from its storeys'), tone: 'blue' } : { label: t('Height guessed'), tone: 'grey' }}>{known === 'guessed' ? t('The map data does not say how high it is') : ''}</StatusLine>
      <Row label={t('Height')}>{heightText(building)}</Row>
      {kind === 'house' && <Row label={t('Storeys, about')}>{fmtInt(storeys)}</Row>}
      <Row label={t('Footprint')}>{fmtInt(ground)} m²</Row>
      <Row label={t('Volume, about')}>{fmtInt(Math.round((ground * (height - foot)) / 10) * 10)} m³</Row>
      {holes.length > 0 && <Row label={t('Courtyards')}>{fmtNum(holes.length, 0)}</Row>}
      {has('sun') && (
        <div className="card-foot pt-[9px]">
          <button onClick={sun} className="flex h-[34px] w-full items-center justify-center gap-[7px] rounded-[10px] bg-brand-50 text-[12px] font-semibold text-brand-ink hover:bg-brand-100 phone:h-[44px] phone:text-[13px]">
            <Sun size={15} strokeWidth={2.1} /> {t('Sun on this building')}
          </button>
        </div>
      )}
    </>
  )
}
