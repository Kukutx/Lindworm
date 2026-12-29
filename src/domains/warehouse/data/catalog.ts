import type { Carrier, CarrierId, PalletLook, Product, ProductKey } from '../types'

export const PRODUCTS: Record<ProductKey, Product> = {
  cardboard: { key: 'cardboard', name: 'Cardboard Box (M)', sku: 'PKG-BOX-M', category: 'Packaging', look: 'cardboard', icon: 'cardboard', unitKg: 0.4 },
  container: { key: 'container', name: 'Plastic Container', sku: 'PKG-CNT-B', category: 'Packaging', look: 'blue', icon: 'blue', unitKg: 1.8 },
  helmet: { key: 'helmet', name: 'Safety Helmet', sku: 'PPE-HLM-Y', category: 'PPE', look: 'cardboard', icon: 'helmet', unitKg: 0.45 },
  tape: { key: 'tape', name: 'Packing Tape', sku: 'PKG-TPE-48', category: 'Packaging', look: 'cardboard', icon: 'tape', unitKg: 0.2 },
  led: { key: 'led', name: 'LED Panel 60×60', sku: 'ELC-LED-60', category: 'Electrical', look: 'cardboard', icon: 'cardboard', unitKg: 2.6 },
  chair: { key: 'chair', name: 'Office Chair', sku: 'FRN-CHR-01', category: 'Furniture', look: 'cardboard', icon: 'cardboard', unitKg: 11 },
  gloves: { key: 'gloves', name: 'Nitrile Gloves', sku: 'PPE-GLV-N', category: 'PPE', look: 'blue', icon: 'blue', unitKg: 0.6 },
  peas: { key: 'peas', name: 'Frozen Peas 10 kg', sku: 'FRZ-PEA-10', category: 'Frozen', look: 'white', icon: 'white', unitKg: 10 },
  water: { key: 'water', name: 'Spring Water 24-pack', sku: 'BEV-WTR-24', category: 'Beverage', look: 'white', icon: 'white', unitKg: 12.5 },
}

export const CARRIERS: Record<CarrierId, Carrier> = {
  waretrack: { id: 'waretrack', name: 'WareTrack', legal: 'WareTrack Freight', tagline: 'Delivering on time, every time', color: '#2f5bea', cab: '#2f5bea' },
  nordline: { id: 'nordline', name: 'Nordline', legal: 'Nordline Logistics', tagline: 'Northbound & beyond', color: '#14958f', cab: '#f4f5f8' },
  cargoviva: { id: 'cargoviva', name: 'Cargoviva', legal: 'Cargoviva', tagline: 'Cargo. Alive.', color: '#f07a26', cab: '#f4f5f8' },
  bluepeak: { id: 'bluepeak', name: 'Bluepeak', legal: 'Bluepeak Foods', tagline: 'Fresh from the peak', color: '#1d2f7c', cab: '#f4f5f8' },
}

const BUILT_IN_CARRIERS = Object.keys(CARRIERS)

/**
 * Whether a name from outside (a backend, a config file) is a product or a
 * carrier this build has. Own keys only: `"constructor"` or `"__proto__"` is
 * not a product, whatever an object's prototype says.
 */
export const isProduct = (key: unknown): key is ProductKey => typeof key === 'string' && Object.hasOwn(PRODUCTS, key)
export const isCarrier = (id: unknown): id is CarrierId => typeof id === 'string' && Object.hasOwn(CARRIERS, id)

/** What a deployment gives to add a carrier; the rest is filled in. */
export interface CarrierInput {
  name: string
  /** Livery colour, as a CSS hex colour. */
  color: string
  legal?: string
  tagline?: string
  /** Cab colour; pale by default, as on the built-in fleets. */
  cab?: string
}

/** What a deployment gives to add a product. `look` is which of the three pallet models stands for it. */
export interface ProductInput {
  name: string
  category?: string
  look?: PalletLook
  sku?: string
  unitKg?: number
}

const HEX = /^#[0-9a-f]{6}$/i
const LOOKS: readonly string[] = ['cardboard', 'blue', 'white']

/**
 * Names every object already has (`__proto__`, `constructor`, `toString`…).
 * As an id from a config file they would reach the catalogue's own machinery
 * instead of adding an entry, so they are refused.
 */
const reserved = (id: string) => id in Object.prototype

/** Adds a carrier to the catalogue, or replaces one. Its trucks are painted from these fields. */
export function registerCarrier(id: string, input: CarrierInput) {
  if (reserved(id)) {
    console.warn(`[waretrack] carrier "${id}" was not added: that name is reserved`)
    return
  }
  if (!id || !input?.name || !HEX.test(input.color ?? '')) {
    console.warn(`[waretrack] carrier "${id}" was not added: it needs a name and a colour like #d0021b`)
    return
  }
  CARRIERS[id] = { id, name: input.name, legal: input.legal ?? input.name, tagline: input.tagline ?? '', color: input.color, cab: HEX.test(input.cab ?? '') ? input.cab! : '#f4f5f8' }
}

/** Adds a product to the catalogue, or replaces one. */
export function registerProduct(key: string, input: ProductInput) {
  if (reserved(key)) {
    console.warn(`[waretrack] product "${key}" was not added: that name is reserved`)
    return
  }
  if (!key || !input?.name) {
    console.warn(`[waretrack] product "${key}" was not added: it needs a name`)
    return
  }
  const look = (LOOKS.includes(input.look ?? '') ? input.look : 'cardboard') as PalletLook
  PRODUCTS[key] = { key, name: input.name, sku: input.sku ?? key.toUpperCase(), category: input.category ?? 'General', look, icon: look, unitKg: typeof input.unitKg === 'number' && input.unitKg > 0 ? input.unitKg : 1 }
}

/** Carriers a deployment has added, which the demo then puts on the road beside the built-in ones. */
export const addedCarriers = (): CarrierId[] => Object.keys(CARRIERS).filter((id) => !BUILT_IN_CARRIERS.includes(id))

export const FIRST_NAMES = ['Sam', 'Noah', 'Ada', 'Alex', 'Luis', 'Zoe', 'Maya', 'Omar', 'Iris', 'Theo', 'Nina', 'Jonas']
export const LAST_NAMES = ['Chen', 'Tanaka', 'Larsen', 'Haddad', 'Walsh', 'Patel', 'Okafor', 'Reyes', 'Novak', 'Brandt']
export const CUSTOMERS = ['Oakridge Market', 'Harbor & Co.', 'Sunvale Grocers', 'Halcyon Retail', 'Northwind Supply', 'Lumen Home', 'Fairway Foods']
export const DESTINATIONS = ['Philadelphia, PA', 'Providence, RI', 'Hartford, CT', 'Albany, NY', 'Baltimore, MD', 'Allentown, PA', 'Stamford, CT']
export const FORKLIFT_MODEL = 'Toyota 8FBE18'
