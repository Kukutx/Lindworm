import type { Carrier, CarrierId, Product, ProductKey } from '../types'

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

export const FIRST_NAMES = ['Sam', 'Noah', 'Ada', 'Alex', 'Luis', 'Zoe', 'Maya', 'Omar', 'Iris', 'Theo', 'Nina', 'Jonas']
export const LAST_NAMES = ['Chen', 'Tanaka', 'Larsen', 'Haddad', 'Walsh', 'Patel', 'Okafor', 'Reyes', 'Novak', 'Brandt']
export const CUSTOMERS = ['Oakridge Market', 'Harbor & Co.', 'Sunvale Grocers', 'Halcyon Retail', 'Northwind Supply', 'Lumen Home', 'Fairway Foods']
export const DESTINATIONS = ['Philadelphia, PA', 'Providence, RI', 'Hartford, CT', 'Albany, NY', 'Baltimore, MD', 'Allentown, PA', 'Stamford, CT']
export const FORKLIFT_MODEL = 'Toyota 8FBE18'
