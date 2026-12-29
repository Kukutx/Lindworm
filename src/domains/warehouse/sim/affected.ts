import type { Affected } from '../../../domain'
import { t } from '../../../i18n'
import type { Truck } from '../types'
import type { Alert } from './alerts'
import { bookingsOf } from './history'
import { fmtTime, truckMinutesToBay } from './view'
import { findForklift, findTruck, world } from './world'

const shipmentOf = (truck: Truck): Affected[] => {
  const shipment = world.shipments[truck.shipmentId]
  return shipment ? [{ ref: null, text: t('Shipment #{shipment} for {customer}', { shipment: shipment.id, customer: shipment.customer }) }] : []
}
const truckOf = (id: string, text: string): Affected => ({ ref: { kind: 'truck', id }, text })

/**
 * What else an alert's cause has a hold on, as far as the world bears it out. Low stock names nothing: a shipment does not
 * say which products are in it.
 */
export function affectedBy({ code, ref, siteId }: Alert): Affected[] {
  const truck = ref?.kind === 'truck' ? findTruck(ref.id) : undefined
  switch (code) {
    case 'truck.held':
    case 'truck.late':
      return truck ? shipmentOf(truck) : []
    case 'truck.stalled': {
      if (!truck) return []
      // It keeps the bay for as long as it stands there.
      const [next] = bookingsOf(truck.dockId, truckMinutesToBay).sort((a, b) => a.start - b.start)
      return [...shipmentOf(truck), ...(next ? [truckOf(next.truck.id, t('{truck}, next at the bay about {time}', { truck: next.truck.id, time: fmtTime(next.start) }))] : [])]
    }
    case 'forklift.battery': {
      const served = findTruck(findForklift(ref!.id)?.truckId ?? '')
      if (!served || served.done >= served.total) return []
      const n = served.total - served.done
      return [truckOf(served.id, t('{truck}, which it is working on: {n} pallets left', { truck: served.id, n }, n))]
    }
    case 'site.full':
      return world.trucks
        .filter((x) => x.siteId === siteId && x.flow === 'inbound' && x.phase !== 'scheduled' && x.done < x.total)
        .map((x) => truckOf(x.id, t('{truck}, bringing {n} pallets', { truck: x.id, n: x.total - x.done }, x.total - x.done)))
    default:
      return []
  }
}
