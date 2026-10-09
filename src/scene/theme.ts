import * as THREE from 'three'
import type { Theme } from '../store/useStore'
import { C } from './materials'

/**
 * How the scene is lit in each theme. The models keep their colours; only the
 * light changes, so night is the same yard under a low blue sky.
 */
export interface SceneLook {
  sky: string
  bounce: string
  hemisphere: number
  ambient: number
  sun: number
  sunColor: string
}

export const LOOKS: Record<Theme, SceneLook> = {
  light: { sky: '#f5f8ff', bounce: '#c2ccf4', hemisphere: 2.25, ambient: 0.42, sun: 0.66, sunColor: '#fff0d4' },
  dark: { sky: '#8ea2f2', bounce: '#27305c', hemisphere: 0.46, ambient: 0.07, sun: 0.2, sunColor: '#cdd8ff' },
}

/** Height of the light above the horizon, as the sine the ground sees it at. */
export const SUN_UP = 0.83

/**
 * The colour open ground comes out under a look, used for the backdrop and
 * the haze so the yard has no visible edge. By day that is the ground colour
 * the palette was designed around.
 */
export function horizonColor(theme: Theme): THREE.Color {
  if (theme === 'light') return new THREE.Color(C.ground)
  const look = LOOKS[theme]
  const light = new THREE.Color(look.sky).multiplyScalar(look.hemisphere)
  light.add(new THREE.Color('#ffffff').multiplyScalar(look.ambient))
  light.add(new THREE.Color(look.sunColor).multiplyScalar(look.sun * SUN_UP))
  return light.multiplyScalar(1 / Math.PI).multiply(new THREE.Color(C.ground))
}
