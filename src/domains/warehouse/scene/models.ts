import * as THREE from 'three'
import { CARRIERS } from '../data/catalog'
import type { CarrierId, IconKey, PalletLook } from '../types'
import { Kit } from '../../../scene/kit'
import { C } from '../../../scene/materials'

const memo = <T,>(make: () => T) => {
  let v: T | undefined
  return () => (v ??= make())
}
const memoBy = <K extends string, T>(make: (k: K) => T) => {
  const m = new Map<K, T>()
  return (k: K) => {
    let v = m.get(k)
    if (v === undefined) m.set(k, (v = make(k)))
    return v
  }
}
const H = Math.PI / 2

/* ---------------------------------------------------------------- */
/*  Truck — nose toward +z, origin on the ground under its centre     */
/* ---------------------------------------------------------------- */
export const BOX = { w: 2.5, h: 2.75, d: 6.3, y: 2.38, z: -1.25 }

function wheel(k: Kit, x: number, z: number, r: number, w: number) {
  k.cyl(r, r, w, C.tyre, x, r, z, [0, 0, H], 22)
  k.cyl(r * 0.5, r * 0.5, w + 0.03, '#c3cad9', x, r, z, [0, 0, H], 16)
  k.cyl(r * 0.2, r * 0.2, w + 0.06, '#8a93a8', x, r, z, [0, 0, H], 10)
}

export const truckGeo = memoBy((id: CarrierId) => {
  const carrier = CARRIERS[id]
  const body = '#f5f6fa'
  const cab = carrier.cab
  const blueCab = id === 'waretrack'
  const k = new Kit()

  // chassis rails, tanks, mudguards
  k.box(2.1, 0.3, 8.3, '#2b3142', 0, 0.78, -0.1, 0.05)
  k.box(2.44, 0.16, 2.3, '#c7cddb', 0, 0.62, 0.35, 0.05)
  k.cyl(0.3, 0.3, 1.1, '#b9c0d1', -1.02, 0.66, 0.75, [H, 0, 0], 16)
  k.cyl(0.3, 0.3, 1.1, '#b9c0d1', 1.02, 0.66, 0.75, [H, 0, 0], 16)

  // cargo box
  k.box(BOX.w, BOX.h, BOX.d, body, 0, BOX.y, BOX.z, 0.07)
  k.box(BOX.w + 0.02, 0.12, BOX.d + 0.02, carrier.color, 0, BOX.y - BOX.h / 2 + 0.05, BOX.z, 0.03)
  for (const x of [-1, 1]) k.box(0.05, 0.06, BOX.d + 0.02, blueCab ? carrier.color : '#d5dae6', (x * BOX.w) / 2, BOX.y + BOX.h / 2 - 0.02, BOX.z)
  k.box(BOX.w + 0.03, 0.06, 0.05, blueCab ? carrier.color : '#d5dae6', 0, BOX.y + BOX.h / 2 - 0.02, BOX.z + BOX.d / 2)
  // rear doors: seam, lock rods, lights, bumper
  const rz = BOX.z - BOX.d / 2
  k.box(0.03, BOX.h - 0.3, 0.02, '#c5cbd9', 0, BOX.y, rz - 0.005)
  for (const x of [-0.62, 0.62]) k.box(0.05, BOX.h - 0.4, 0.04, '#aeb6c8', x, BOX.y, rz - 0.015)
  for (const x of [-1.05, 1.05]) k.box(0.2, 0.12, 0.05, '#ef5350', x, 0.98, rz - 0.01, 0.02)
  k.box(2.3, 0.14, 0.14, '#2b3142', 0, 0.62, rz + 0.02, 0.03)

  // cab
  const cz = 3.3
  k.box(2.4, 2.25, 2.15, cab, 0, 1.92, cz, 0.2)
  k.box(2.26, 0.12, 1.9, blueCab ? C.blueDark : '#dfe3ee', 0, 3.06, cz - 0.05, 0.05)
  // glass band: windshield + side windows
  k.box(2.12, 0.86, 0.1, C.glass, 0, 2.42, cz + 1.05, 0.04)
  for (const x of [-1.18, 1.18]) k.box(0.08, 0.72, 1.05, C.glass, x, 2.44, cz + 0.35, 0.03)
  // grille, bumper, lamps
  k.box(1.5, 0.62, 0.08, '#20263a', 0, 1.5, cz + 1.07, 0.04)
  for (let i = 0; i < 4; i++) k.box(1.36, 0.035, 0.04, '#59617a', 0, 1.3 + i * 0.13, cz + 1.1)
  k.box(2.46, 0.4, 0.34, '#eef0f6', 0, 0.82, cz + 0.98, 0.1)
  for (const x of [-0.92, 0.92]) k.box(0.34, 0.16, 0.06, '#fff4c9', x, 0.86, cz + 1.14, 0.03)
  // mirrors, steps
  for (const x of [-1.34, 1.34]) {
    k.box(0.12, 0.42, 0.14, '#20263a', x, 2.36, cz + 0.95, 0.04)
    k.box(0.36, 0.08, 0.5, '#c7cddb', x * 0.9, 0.86, cz + 0.2, 0.03)
  }

  // axles
  for (const x of [-1.06, 1.06]) {
    wheel(k, x, 3.2, 0.5, 0.36)
    wheel(k, x, -2.05, 0.5, 0.46)
    wheel(k, x, -3.25, 0.5, 0.46)
  }
  return k.build()
})

/** Two outward-facing planes carrying the carrier livery. */
export const trailerDecalGeo = memo(() => {
  const w = BOX.d - 0.2
  const h = BOX.h - 0.2
  const right = new THREE.PlaneGeometry(w, h)
  right.rotateY(H)
  right.translate(BOX.w / 2 + 0.004, BOX.y, BOX.z)
  const left = new THREE.PlaneGeometry(w, h)
  left.rotateY(-H)
  left.translate(-BOX.w / 2 - 0.004, BOX.y, BOX.z)
  const k = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'uv'] as const) {
    const a = right.attributes[name]
    const b = left.attributes[name]
    const merged = new Float32Array(a.array.length + b.array.length)
    merged.set(a.array as Float32Array, 0)
    merged.set(b.array as Float32Array, a.array.length)
    k.setAttribute(name, new THREE.BufferAttribute(merged, a.itemSize))
  }
  const ia = Array.from(right.index!.array)
  const ib = Array.from(left.index!.array).map((i) => i + right.attributes.position.count)
  k.setIndex([...ia, ...ib])
  return k
})

/* ---------------------------------------------------------------- */
/*  Forklift — forks toward +z                                        */
/* ---------------------------------------------------------------- */
export const FORK_REACH = 1.84
export const FORK_TRAVEL = 0.55

export const forkliftBodyGeo = memo(() => {
  const k = new Kit()
  // chassis and counterweight
  k.box(1.12, 0.46, 1.95, '#3c6aea', 0, 0.5, -0.1, 0.1)
  k.box(1.16, 0.74, 0.92, C.forkYellow, 0, 0.98, -0.66, 0.2)
  k.box(1.04, 0.36, 0.86, C.forkYellow, 0, 0.9, 0.12, 0.1)
  k.box(0.9, 0.3, 0.3, C.forkYellow, 0, 0.82, 0.68, 0.08)
  // seat and operator
  k.box(0.52, 0.12, 0.5, '#252b3c', 0, 1.2, -0.18, 0.04)
  k.box(0.52, 0.5, 0.12, '#252b3c', 0, 1.45, -0.44, 0.04)
  k.box(0.44, 0.52, 0.3, '#f08a3c', 0, 1.55, -0.2, 0.1)
  k.box(0.46, 0.14, 0.32, '#f6c23c', 0, 1.56, -0.2, 0.04)
  k.sphere(0.17, '#e7b28c', 0, 1.97, -0.18)
  k.sphere(0.185, '#2a2f40', 0, 2.03, -0.2, [1, 0.72, 1.04])
  for (const x of [-0.28, 0.28]) k.box(0.13, 0.13, 0.5, '#f08a3c', x, 1.5, 0.08, 0.05, [0.5, 0, 0])
  k.cyl(0.03, 0.03, 0.55, '#252b3c', 0, 1.3, 0.38, [-0.5, 0, 0], 8)
  k.cyl(0.17, 0.17, 0.04, '#252b3c', 0, 1.53, 0.26, [H - 0.5, 0, 0], 16)
  // overhead guard
  for (const [x, z] of [[-0.5, 0.56], [0.5, 0.56], [-0.5, -0.82], [0.5, -0.82]]) k.box(0.075, 1.3, 0.075, '#1c2130', x, 1.68, z, 0.02)
  k.box(1.12, 0.07, 1.5, '#1c2130', 0, 2.34, -0.13, 0.03)
  for (let i = 0; i < 4; i++) k.box(1.0, 0.04, 0.07, '#39415a', 0, 2.39, -0.62 + i * 0.33)
  // wheels
  for (const x of [-0.56, 0.56]) {
    wheel(k, x, 0.56, 0.33, 0.26)
    wheel(k, x * 0.9, -0.74, 0.27, 0.24)
  }
  // mast
  for (const x of [-0.36, 0.36]) k.box(0.1, 2.25, 0.13, '#1c2130', x, 1.3, 0.98, 0.02)
  k.box(0.82, 0.09, 0.1, '#1c2130', 0, 2.38, 0.98)
  k.box(0.82, 0.09, 0.1, '#1c2130', 0, 1.25, 0.98)
  k.cyl(0.05, 0.05, 1.5, '#8a93a8', 0, 1.0, 0.98, [0, 0, 0], 10)
  return k.build()
})

/** Carriage and tines; animated on y by FORK_TRAVEL * lift. */
export const forkliftForksGeo = memo(() => {
  const k = new Kit()
  k.box(0.98, 0.42, 0.07, '#1c2130', 0, 0.38, 1.08, 0.02)
  k.box(0.98, 0.06, 0.06, '#1c2130', 0, 1.0, 1.08)
  for (const x of [-0.45, -0.15, 0.15, 0.45]) k.box(0.05, 0.62, 0.05, '#1c2130', x, 0.7, 1.08)
  for (const x of [-0.27, 0.27]) {
    k.box(0.12, 0.05, 1.18, '#2b3246', x, 0.085, 1.08 + 0.59, 0.015)
    k.box(0.12, 0.4, 0.06, '#2b3246', x, 0.28, 1.1)
  }
  return k.build()
})

/* ---------------------------------------------------------------- */
/*  Pallets                                                           */
/* ---------------------------------------------------------------- */
function woodPallet(k: Kit, color: string, dark: string) {
  for (const z of [-0.42, 0, 0.42]) k.box(1.2, 0.035, 0.14, dark, 0, 0.018, z)
  for (const x of [-0.52, 0, 0.52]) for (const z of [-0.42, 0, 0.42]) k.box(0.15, 0.085, 0.15, dark, x, 0.078, z)
  for (let i = 0; i < 5; i++) k.box(1.2, 0.035, 0.17, color, 0, 0.138, -0.41 + i * 0.205)
}
function plasticPallet(k: Kit, color: string) {
  k.box(1.22, 0.07, 1.02, color, 0, 0.125, 0, 0.02)
  for (const x of [-0.5, 0, 0.5]) k.box(0.18, 0.1, 1.0, color, x, 0.05, 0, 0.02)
}

export const PALLET_SCALE = 1.26

/** Small deterministic jitter so stacks never look machine-perfect. */
const jit = (i: number, amp: number) => (((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1) - 0.0) * amp

export const palletGeo = memoBy((key: `${PalletLook}:${0 | 1}`) => {
  const [look, variant] = key.split(':') as [PalletLook, string]
  const v = Number(variant)
  const k = new Kit(1)
  const base = 0.156
  if (look === 'cardboard') {
    woodPallet(k, C.wood, '#b27f4c')
    const bw = 0.57
    const bd = 0.48
    const bh = 0.5
    let n = 0
    for (let layer = 0; layer < 2; layer++) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          n++
          if (v === 1 && layer === 1 && sx === 1 && sz === -1) continue
          const s = n + v * 17
          const x = sx * (bw / 2 + 0.012) + jit(s, 0.03)
          const z = sz * (bd / 2 + 0.012) + jit(s + 5, 0.03)
          const y = base + bh / 2 + layer * (bh + 0.006)
          const ry = jit(s + 9, 0.07)
          const shade = (n + layer) % 3 === 0 ? '#e2b384' : n % 2 ? C.tan : '#edc394'
          k.box(bw, bh, bd, shade, x, y, z, 0.022, [0, ry, 0])
          k.box(bw * 1.002, 0.012, 0.085, C.tanDark, x, y + bh / 2 + 0.002, z, 0, [0, ry, 0])
          k.box(0.085, bh * 0.36, bd * 1.004, C.tanDark, x, y + bh * 0.33, z, 0, [0, ry, 0])
        }
      }
    }
  } else if (look === 'blue') {
    plasticPallet(k, C.blueDark)
    const bw = 0.58
    const bd = 0.48
    const bh = 0.35
    let n = 0
    for (let layer = 0; layer < 3; layer++) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          n++
          if (v === 1 && layer === 2 && sx === -1) continue
          const x = sx * (bw / 2 + 0.01)
          const z = sz * (bd / 2 + 0.01)
          const y = base + bh / 2 + layer * (bh + 0.008)
          k.box(bw, bh, bd, n % 2 ? '#3566ee' : '#2d59e2', x, y, z, 0.03)
          k.box(bw * 1.02, 0.05, bd * 1.03, '#5b86f6', x, y + bh / 2 - 0.03, z, 0.02)
        }
      }
    }
  } else {
    plasticPallet(k, C.blue)
    const bw = 0.58
    const bd = 0.48
    const bh = 0.46
    let n = 0
    for (let layer = 0; layer < 2; layer++) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          n++
          if (v === 1 && layer === 1 && sx === 1 && sz === 1) continue
          const x = sx * (bw / 2 + 0.012) + jit(n, 0.02)
          const z = sz * (bd / 2 + 0.012)
          const y = base + bh / 2 + layer * (bh + 0.006)
          k.box(bw, bh, bd, n % 2 ? '#f3f5fa' : '#e7eaf3', x, y, z, 0.03)
          k.box(bw * 1.004, 0.05, bd * 1.006, '#cfd6e6', x, y + 0.02, z)
        }
      }
    }
  }
  const geo = k.build()
  // Diorama scale: loads read a little larger than life next to the vehicles.
  geo.scale(PALLET_SCALE, PALLET_SCALE, PALLET_SCALE)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
})

export const PALLET_SIZE: Record<PalletLook, [number, number, number]> = {
  cardboard: [1.62, 1.52, 1.38],
  blue: [1.62, 1.6, 1.38],
  white: [1.62, 1.42, 1.38],
}

/* ---------------------------------------------------------------- */
/*  Yard furniture                                                    */
/* ---------------------------------------------------------------- */
/** Selective pallet racking, two bays wide, three beam levels. */
export const rackGeo = memo(() => {
  const k = new Kit(1)
  const len = 5.2
  const depth = 1.15
  const height = 4.7
  for (const x of [-len / 2, 0, len / 2]) {
    for (const z of [-depth / 2, depth / 2]) k.box(0.11, height, 0.11, C.blue, x, height / 2, z, 0.02)
    for (let i = 0; i < 5; i++) k.box(0.05, 0.05, depth, C.blueLight, x, 0.5 + i * 0.95, 0, 0, [i % 2 ? 0.7 : -0.7, 0, 0])
  }
  const levels = [0.18, 1.72, 3.24]
  levels.forEach((y, li) => {
    for (const z of [-depth / 2, depth / 2]) k.box(len, 0.13, 0.07, '#f29a2e', 0, y, z, 0.02)
    for (const bay of [-1, 1]) {
      for (const half of [-1, 1]) {
        const i = li * 7 + bay * 3 + half
        const x = bay * (len / 4) + half * 0.62 + jit(i, 0.05)
        const tall = 0.9 + Math.abs(jit(i + 3, 0.4))
        k.box(1.12, 0.1, 0.98, C.wood, x, y + 0.12, 0, 0.01)
        k.box(1.04, tall, 0.9, i % 3 === 0 ? '#e2b384' : C.tan, x, y + 0.18 + tall / 2, 0, 0.03, [0, jit(i + 1, 0.06), 0])
        k.box(1.045, 0.014, 0.09, C.tanDark, x, y + 0.18 + tall + 0.003, 0)
        k.box(0.09, tall * 0.4, 0.905, C.tanDark, x, y + 0.18 + tall * 0.8, 0)
      }
    }
  })
  return k.build()
})

/** 20 ft shipping container, long axis on x. */
export const containerGeo = memoBy((color: string) => {
  const k = new Kit(1)
  const L = 6.06
  const W = 2.44
  const Hh = 2.59
  const base = new THREE.Color(color)
  const dark = '#' + base.clone().multiplyScalar(0.8).getHexString()
  const light = '#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.18).getHexString()
  k.box(L, Hh, W, color, 0, Hh / 2, 0, 0.04)
  const ribs = 19
  for (let i = 0; i < ribs; i++) {
    const x = -L / 2 + 0.3 + (i * (L - 0.6)) / (ribs - 1)
    for (const z of [-W / 2, W / 2]) k.box(0.13, Hh - 0.36, 0.05, i % 2 ? dark : light, x, Hh / 2, z)
  }
  // frame and corner castings
  for (const z of [-W / 2, W / 2]) {
    k.box(L + 0.03, 0.16, 0.09, dark, 0, 0.08, z)
    k.box(L + 0.03, 0.16, 0.09, dark, 0, Hh - 0.08, z)
  }
  for (const x of [-L / 2, L / 2]) {
    for (const z of [-W / 2, W / 2]) k.box(0.16, Hh + 0.02, 0.16, dark, x, Hh / 2, z)
    // doors
    k.box(0.05, Hh - 0.3, W - 0.3, light, x, Hh / 2, 0)
    for (const z of [-0.7, -0.25, 0.25, 0.7]) k.box(0.07, Hh - 0.4, 0.05, '#dfe5f2', x + Math.sign(x) * 0.02, Hh / 2, z)
  }
  return k.build()
})

/** Forklift charger cabinet facing +z. */
export const chargerGeo = memo(() => {
  const k = new Kit(1)
  k.box(0.78, 1.5, 0.56, '#f3f5fa', 0, 0.75, 0, 0.09)
  k.box(0.8, 0.1, 0.58, '#d5dbe8', 0, 0.06, 0, 0.03)
  // Dark bezel: the status lights draw the LED's colour in front of it.
  k.box(0.5, 0.06, 0.03, '#27304a', 0, 1.2, 0.285, 0.015)
  k.box(0.34, 0.22, 0.03, '#27304a', 0, 0.94, 0.285, 0.02)
  k.box(0.12, 0.3, 0.12, '#27304a', 0.42, 0.72, 0.12, 0.03)
  return k.build()
})

/** Map pin: body (blue) — the white eye is a separate tiny mesh so it can stay unlit. */
export const pinGeo = memo(() => {
  const pts: THREE.Vector2[] = []
  const R = 0.46
  // tip at y = 0, ball centred at y = 1.05
  for (let i = 0; i <= 28; i++) {
    const a = -1.02 + (i / 28) * (Math.PI / 2 + 1.02)
    pts.push(new THREE.Vector2(Math.cos(a) * R, 1.05 + Math.sin(a) * R))
  }
  pts.unshift(new THREE.Vector2(0.001, 0))
  const g = new THREE.LatheGeometry(pts, 28)
  g.scale(1, 1, 0.5)
  g.computeVertexNormals()
  return g
})

/** A tree in two shapes; trunk and canopy are baked together for instancing. */
export const treeGeo = memoBy((variant: 'a' | 'b') => {
  const k = new Kit(1)
  k.cyl(0.11, 0.15, 1.7, C.trunk, 0, 0.85, 0, [0, 0, 0], 8)
  if (variant === 'a') {
    k.sphere(0.82, C.tree, 0, 2.3, 0, [1, 1.2, 1], 2)
  } else {
    k.sphere(0.76, C.tree, 0, 2.25, 0, [1, 1.15, 1], 2)
    k.sphere(0.42, C.treeDark, 0.62, 0.34, 0.3, [1.2, 0.85, 1], 2)
  }
  return k.build()
})

/** Rooftop condenser / HVAC unit, 2.2 × 1 × 1.4. */
export const hvacGeo = memo(() => {
  const k = new Kit(1)
  k.box(2.2, 0.9, 1.4, '#dfe3ee', 0, 0.55, 0, 0.06)
  k.box(2.3, 0.1, 1.5, '#c5cbda', 0, 0.06, 0)
  for (const x of [-0.55, 0.55]) {
    k.cyl(0.42, 0.42, 0.06, '#7d869c', x, 1.02, 0, [0, 0, 0], 20)
    k.cyl(0.14, 0.14, 0.09, '#dfe3ee', x, 1.03, 0, [0, 0, 0], 12)
  }
  return k.build()
})

/** Parked box trailer without a tractor, nose toward +z. */
export const trailerGeo = memo(() => {
  const k = new Kit(1)
  k.box(2.5, 2.7, 8.2, '#f1f3f8', 0, 2.4, 0, 0.07)
  k.box(2.52, 0.12, 8.22, '#3a66ea', 0, 1.1, 0, 0.03)
  k.box(2.0, 0.25, 7.4, '#2b3142', 0, 0.85, 0)
  for (const x of [-1.05, 1.05]) {
    wheel(k, x, -2.2, 0.5, 0.42)
    wheel(k, x, -3.3, 0.5, 0.42)
    k.box(0.1, 0.9, 0.1, '#8a93a8', x * 0.7, 0.45, 2.8)
  }
  return k.build()
})

/* ---------------------------------------------------------------- */
/*  Product icons (rendered to thumbnails for the UI)                 */
/* ---------------------------------------------------------------- */
export const iconGeo = memoBy((key: IconKey) => {
  const k = new Kit()
  if (key === 'cardboard') {
    k.box(1, 0.86, 1, C.tan, 0, 0.43, 0, 0.04)
    k.box(1.004, 0.02, 0.17, C.tanDark, 0, 0.865, 0)
    k.box(0.17, 0.32, 1.006, C.tanDark, 0, 0.72, 0)
  } else if (key === 'blue') {
    k.box(1.08, 0.7, 0.9, '#2f5cea', 0, 0.35, 0, 0.06)
    k.box(1.14, 0.12, 0.96, '#5b86f6', 0, 0.68, 0, 0.04)
    k.box(0.5, 0.12, 0.92, '#2448c6', 0, 0.4, 0, 0.03)
  } else if (key === 'white') {
    k.box(1.04, 0.74, 0.94, '#f1f3f9', 0, 0.37, 0, 0.05)
    k.box(1.045, 0.16, 0.945, '#c9d6f5', 0, 0.42, 0)
    k.box(1.045, 0.02, 0.16, '#c9d0e0', 0, 0.745, 0)
  } else if (key === 'helmet') {
    k.add(new THREE.SphereGeometry(0.5, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), '#f8b62a', [0, 0.1, 0], [0, 0, 0], [1, 0.92, 1.12])
    k.cyl(0.6, 0.6, 0.07, '#f8b62a', 0, 0.1, 0.06, [0, 0, 0], 28)
    k.box(0.12, 0.42, 1.0, '#fbd062', 0, 0.3, 0, 0.06)
  } else {
    k.add(new THREE.TorusGeometry(0.4, 0.2, 14, 32), '#e9bd8c', [0, 0.6, 0], [0, 0.6, 0], [1, 1, 1.5])
    k.add(new THREE.TorusGeometry(0.21, 0.035, 8, 24), '#c59a6b', [0.17, 0.6, 0.25], [0, 0.6, 0])
  }
  return k.build()
})
