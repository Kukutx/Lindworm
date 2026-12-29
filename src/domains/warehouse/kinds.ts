import { BatteryCharging, Container, Forklift, MapPin, Package, Truck, Warehouse } from 'lucide-react'
import type { KindSpec } from '../../domain'
import { t } from '../../i18n'
import type { EntityKind } from './types'

/** Each kind of thing in the yard: its mark in the search results, its name, and how close the camera goes to one. */
export const KINDS: Record<EntityKind, KindSpec> = {
  site: { icon: MapPin, label: () => t('Site'), focusZoom: 0 },
  truck: { icon: Truck, label: () => t('Truck'), focusZoom: 30, follows: true },
  forklift: { icon: Forklift, label: () => t('Forklift'), focusZoom: 34, follows: true },
  pallet: { icon: Package, label: () => t('Pallet'), focusZoom: 36 },
  dock: { icon: Warehouse, label: () => t('Dock'), focusZoom: 30 },
  charger: { icon: BatteryCharging, label: () => t('Charger'), focusZoom: 36 },
  container: { icon: Container, label: () => t('Container'), focusZoom: 30 },
}
