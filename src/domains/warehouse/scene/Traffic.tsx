import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { buildLeg, sampleLeg, type PathSample } from '../sim/path'
import { world } from '../sim/world'
import { useStore } from '../../../store/useStore'
import type { PathLeg, Vec2 } from '../types'
import { Kit } from '../../../scene/kit'
import { mats } from '../../../scene/materials'

const H = Math.PI / 2

function wheels(k: Kit, x: number, zs: number[], r: number) {
  for (const z of zs) {
    for (const s of [-1, 1]) {
      k.cyl(r, r, 0.22, '#232733', s * x, r, z, [0, 0, H], 16)
      k.cyl(r * 0.5, r * 0.5, 0.24, '#c3cad9', s * x, r, z, [0, 0, H], 12)
    }
  }
}

/** Passenger car, nose toward +z. */
function carGeo(color: string) {
  const k = new Kit(1)
  k.box(1.78, 0.55, 4.2, color, 0, 0.62, 0, 0.16)
  k.box(1.6, 0.5, 2.2, '#1b2236', 0, 1.1, -0.15, 0.16)
  k.box(1.5, 0.08, 1.8, color, 0, 1.36, -0.15, 0.04)
  for (const x of [-0.6, 0.6]) {
    k.box(0.34, 0.12, 0.06, '#fff4c9', x, 0.7, 2.09, 0.02)
    k.box(0.34, 0.1, 0.06, '#ef5350', x, 0.72, -2.09, 0.02)
  }
  wheels(k, 0.82, [1.3, -1.3], 0.33)
  return k.build()
}

/** Panel van, nose toward +z. */
function vanGeo(color: string) {
  const k = new Kit(1)
  k.box(1.95, 1.75, 5.0, color, 0, 1.25, 0, 0.16)
  k.box(1.8, 0.62, 0.1, '#1b2236', 0, 1.62, 2.47, 0.04)
  for (const x of [-0.96, 0.96]) k.box(0.06, 0.55, 1.0, '#1b2236', x, 1.62, 1.75, 0.03)
  k.box(1.97, 0.16, 5.02, '#2f5cea', 0, 0.62, 0, 0.04)
  for (const x of [-0.68, 0.68]) k.box(0.34, 0.14, 0.06, '#fff4c9', x, 0.82, 2.5, 0.02)
  wheels(k, 0.9, [1.6, -1.6], 0.36)
  return k.build()
}

interface Car {
  leg: PathLeg
  s: number
  /** Cruising speed, and the speed it is doing right now. */
  speed: number
  v: number
  geo: THREE.BufferGeometry
}

const probe: PathSample = { x: 0, z: 0, dx: 0, dz: 1 }

const PAINT = ['#f4f5f9', '#2f5cea', '#dfe3ee', '#17a79d', '#f4f5f9', '#3b6bee', '#f0b23b']

function buildTraffic(): Car[] {
  const cars: Car[] = []
  const body = PAINT.map(carGeo)
  const vans = ['#f4f5f9', '#e6eaf4'].map(vanGeo)
  const pick = (i: number) => (i % 4 === 3 ? vans[i % vans.length] : body[i % body.length])

  // Ring road around the managed blocks, driven clockwise in the right-hand lane.
  const ring: Vec2[] = [
    [0, -39],
    [135, -39],
    [135, 291],
    [-135, 291],
    [-135, -39],
    [0, -39],
  ]
  const loop = buildLeg(ring, 7.2, false, 6)
  for (let i = 0; i < 6; i++) cars.push({ leg: loop, s: (loop.length * (i + ((i * 37) % 10) / 24)) / 6, speed: 7.2, v: 7.2, geo: pick(i) })

  // Eastbound through-traffic on the far lane of each cross street. Site
  // trucks keep to the near lane, so the two never share tarmac.
  ;[45, 129, 213].forEach((z, row) => {
    const lane = buildLeg(
      [
        [-286, z],
        [286, z],
      ],
      6.4 + row * 0.5,
    )
    for (let i = 0; i < 3; i++) cars.push({ leg: lane, s: (lane.length * (i + row * 0.37 + ((i * 53) % 7) / 20)) / 3, speed: lane.speed, v: lane.speed, geo: pick(i + row * 3 + 6) })
  })
  return cars
}

/** Ambient cars and vans; purely decorative, they are not selectable. */
export function Traffic() {
  const cars = useMemo(() => buildTraffic(), [])
  const refs = useRef<(THREE.Mesh | null)[]>([])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1) * useStore.getState().speed
    if (dt === 0) return
    cars.forEach((car, i) => {
      const mesh = refs.current[i]
      if (!mesh) return

      // Give way: brake for a truck crossing just ahead, and keep a gap to the car in front.
      let blocked = false
      for (const reach of [5.5, 10.5]) {
        const a = sampleLeg(car.leg, (car.s + reach) % car.leg.length, probe)
        for (const t of world.trucks) {
          if (t.phase === 'scheduled' || t.phase === 'working') continue
          if (Math.abs(t.x - a.x) < 4.3 && Math.abs(t.z - a.z) < 4.3) blocked = true
        }
      }
      for (const other of cars) {
        if (other === car || other.leg !== car.leg) continue
        const gap = (other.s - car.s + car.leg.length) % car.leg.length
        if (gap < 9) blocked = true
      }
      car.v += ((blocked ? 0 : car.speed) - car.v) * Math.min(1, dt * (blocked ? 4 : 1.2))
      car.s = (car.s + car.v * dt) % car.leg.length
      const p = sampleLeg(car.leg, car.s)
      mesh.position.set(p.x, 0, p.z)
      // ease the heading so corners read as steering, not snapping
      const want = Math.atan2(p.dx, p.dz)
      let d = (want - mesh.rotation.y) % (Math.PI * 2)
      if (d > Math.PI) d -= Math.PI * 2
      if (d < -Math.PI) d += Math.PI * 2
      mesh.rotation.y += d * Math.min(1, dt * 8)
    })
  })

  return (
    <>
      {cars.map((car, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          geometry={car.geo}
          material={mats().vc}
          castShadow
        />
      ))}
    </>
  )
}
