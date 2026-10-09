import { useMemo } from 'react'
import { buildStaticWorld } from './staticWorld'

/** Ground, roads, markings, fences, planting and the surrounding city. */
export function Environment() {
  const world = useMemo(() => buildStaticWorld(), [])
  return <primitive object={world} />
}
