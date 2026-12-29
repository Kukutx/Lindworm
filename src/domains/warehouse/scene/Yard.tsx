import { SITE_ORDER } from '../data/sites'
import { Containers } from './Container'
import { Environment } from './Environment'
import { Forklifts } from './Forklift'
import { Pallets } from './Pallet'
import { StatusLights } from './StatusLights'
import { Traffic } from './Traffic'
import { Trucks } from './Truck'
import { Warehouse } from './Warehouse'

/** The city, its sites and everything that stands or moves in their yards. */
export function Yard() {
  return (
    <>
      <Environment />
      {SITE_ORDER.map((id) => (
        <Warehouse key={id} id={id} />
      ))}
      <Containers />
      <Pallets />
      <Trucks />
      <Forklifts />
      <Traffic />
      <StatusLights />
    </>
  )
}
