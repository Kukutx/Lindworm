import * as THREE from 'three'
import type { SunAt } from '../twin/sun'
import type { Theme } from '../store/useStore'
import { horizonColor, LOOKS, type SceneLook } from './theme'

/**
 * The light over the scene: as each theme has it, or, while the sun is being looked at, as it falls at that place and
 * moment. `CameraRig` works it out each frame, and what goes by it (windows lit at night) reads it here.
 */

/** Where the light of a theme comes from: over the reader's left shoulder, wherever the sun would be. */
export const LIGHT_DIR = new THREE.Vector3(-0.62, 1.0, 0.3).normalize()

export interface Light {
  sky: THREE.Color
  bounce: THREE.Color
  hemisphere: number
  ambient: number
  sun: number
  sunColor: THREE.Color
  /** What lies behind everything, and the haze far off. */
  backdrop: THREE.Color
  /** The way to the light. */
  way: THREE.Vector3
  /** How dark it is, from 0, day, to 1: windows are lit by it. */
  night: number
}

const lightOf = (look: SceneLook, theme: Theme): Light => ({ ...look, sky: new THREE.Color(look.sky), bounce: new THREE.Color(look.bounce), sunColor: new THREE.Color(look.sunColor), backdrop: horizonColor(theme), way: LIGHT_DIR.clone(), night: theme === 'dark' ? 1 : 0 })

const smooth = (from: number, to: number, n: number) => THREE.MathUtils.smoothstep(n, from, to)
const [LOW, HIGH] = [new THREE.Color('#ff9a58'), new THREE.Color('#fff1d8')]
const DUSK = new THREE.Color('#f3cdb8')
const white = new THREE.Color('#ffffff')

/** The light a theme has; clearer over a town, whose roofs and streets are told apart by their shadows. */
export const themeLight = (theme: Theme, town = false) => lightOf(town ? { ...LOOKS[theme], ...(theme === 'dark' ? { sun: 0.5, hemisphere: 0.4 } : { hemisphere: 1.68, ambient: 0.34, sun: 1.4 }) } : LOOKS[theme], theme)

/** The light of the sun where it stands: shadows as clear as they are outside, warm while it is low, night once it is down. */
export function sunLight(sun: SunAt, way: readonly [number, number, number]): Light {
  const [day, night] = [lightOf(LOOKS.light, 'light'), lightOf(LOOKS.dark, 'dark')]
  const up = smooth(-9, 7, sun.altitude)
  const high = smooth(1, 26, sun.altitude)
  const dusk = up * (1 - smooth(2, 16, sun.altitude))
  const mix = (a: number, b: number) => a + (b - a) * up
  const lit: Light = {
    sky: night.sky.clone().lerp(day.sky, up).lerp(DUSK, dusk * 0.35),
    bounce: night.bounce.clone().lerp(day.bounce, up),
    // Less of the sky's light than a theme has, and more of the sun's: it is the shadows that are being looked at.
    hemisphere: mix(night.hemisphere, 1.5 + 0.1 * high),
    ambient: mix(night.ambient, 0.3),
    sun: 1.75 * smooth(-0.6, 9, sun.altitude),
    sunColor: LOW.clone().lerp(HIGH, high),
    backdrop: night.backdrop.clone().lerp(day.backdrop, up).lerp(DUSK, dusk * 0.3),
    way: new THREE.Vector3(...way),
    night: 1 - smooth(-5, 5, sun.altitude),
  }
  lit.backdrop.lerp(white, 0.02 * high)
  return lit
}

/** The light just now. */
export const sky = themeLight('light')

/** Moves the light `k` of the way to another. */
export function towards(to: Light, k: number) {
  for (const key of ['sky', 'bounce', 'sunColor', 'backdrop'] as const) sky[key].lerp(to[key], k)
  for (const key of ['hemisphere', 'ambient', 'sun', 'night'] as const) sky[key] = Math.abs(to[key] - sky[key]) < 1e-3 ? to[key] : sky[key] + (to[key] - sky[key]) * k
  sky.way.lerp(to.way, k).normalize()
}
