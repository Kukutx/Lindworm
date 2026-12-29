import type { AppConfig } from '../../app/config'
import type { ExtensionApi } from '../../app/extensions'
import { registerCarrier, registerProduct, type CarrierInput, type ProductInput } from './data/catalog'
import { ALERT_RULES, addAlertRule, type AlertRule } from './sim/alerts'

/** What a deployment's extension may call when the warehouse is shown, beside the shell's own (`app/extensions.ts`). */
export interface WarehouseExtensionApi {
  /** A carrier the catalogue does not have: its trucks get a livery in its colour, with its name. */
  addCarrier(id: string, carrier: CarrierInput): void
  /** A product the catalogue does not have: a name, a category and which of the pallet looks to draw it with. */
  addProduct(key: string, product: ProductInput): void
  /** A rule that is run with the built-in ones every time alerts are worked out. */
  addAlertRule(rule: AlertRule): void
  /** The thresholds of the built-in alert rules, to read or to change. */
  alertRules: typeof ALERT_RULES
}

export type WarehouseExtension = (api: ExtensionApi & WarehouseExtensionApi) => void

export const warehouseExtensionApi: WarehouseExtensionApi = {
  addCarrier: registerCarrier,
  addProduct: registerProduct,
  addAlertRule,
  alertRules: ALERT_RULES,
}

/** Applies what the config file says about the catalogue and the alert thresholds. */
export function applyCatalog(config: Pick<AppConfig, 'catalog' | 'alerts'>) {
  const { carriers, products } = config.catalog as { carriers?: Record<string, CarrierInput>; products?: Record<string, ProductInput> }
  for (const [id, carrier] of Object.entries(carriers ?? {})) if (carrier?.name && carrier.color) registerCarrier(id, carrier)
  for (const [key, product] of Object.entries(products ?? {})) if (product?.name) registerProduct(key, product)
  for (const [name, value] of Object.entries(config.alerts)) {
    if (Object.hasOwn(ALERT_RULES, name) && typeof value === 'number' && Number.isFinite(value) && value >= 0) ALERT_RULES[name as keyof typeof ALERT_RULES] = value
  }
}
