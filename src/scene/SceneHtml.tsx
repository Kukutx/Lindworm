import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { ComponentProps } from 'react'

/**
 * drei's `Html`, drawn once the canvas has connected its pointer events. `Html` puts its element in the
 * layer the events are connected to, or in the canvas's parent until they are, which is after the canvas
 * first draws: one drawn then (a pick opened from a link) moves across, replacing the React root it is
 * drawn with, and a root replaced during the page's own update can lose what it drew, leaving no pill.
 */
export function SceneHtml(props: ComponentProps<typeof Html>) {
  const ready = useThree((s) => !!s.events.connected)
  return ready ? <Html {...props} /> : null
}
