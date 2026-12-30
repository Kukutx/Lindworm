import * as THREE from 'three'

/** From dark, no sun, to light, all day; and from nothing taken to much of it. */
export const HOURS = ['#1c2f6e', '#2f55b8', '#5f8ee6', '#a9c6f7', '#e9f1ff']
export const TAKEN = ['#ffd9b8', '#ff9f5a', '#e2621b', '#9c3307']
/** Hours taken at which its colour is at its darkest. */
export const MOST_TAKEN = 4
const ramp = (colors: readonly string[]) => {
  const list = colors.map((c) => new THREE.Color(c).convertLinearToSRGB())
  return (k: number): [number, number, number] => {
    const f = Math.min(0.9999, k > 0 ? k : 0) * (list.length - 1)
    const c = list[Math.floor(f)].clone().lerp(list[Math.floor(f) + 1], f % 1)
    return [c.r * 255, c.g * 255, c.b * 255]
  }
}
export const [hoursColor, takenColor] = [ramp(HOURS), ramp(TAKEN)]
