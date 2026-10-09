import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { SITE_ORDER } from '../data/sites'
import { recordHistory } from '../sim/history'
import { worldSource } from '../sim/source'
import { world } from '../sim/world'
import { useStore } from '../store/useStore'
import { FOV, cam } from './camera'
import { recordFrame, registerCapture } from './capture'
import { CameraRig } from './CameraRig'
import { Containers } from './Container'
import { Environment } from './Environment'
import { Forklifts } from './Forklift'
import { Overlays } from './Overlays'
import { InteriorScene } from './interior/InteriorScene'
import { horizonColor } from './theme'
import { Pallets } from './Pallet'
import { StatusLights } from './StatusLights'
import { Traffic } from './Traffic'
import { Trucks } from './Truck'
import { Warehouse } from './Warehouse'

/** Advances the simulation every frame and pulses the UI a few times a second. */
function SimDriver() {
  const acc = useRef(0)
  const advance = useThree((s) => s.advance)
  const gl = useThree((s) => s.gl)

  // Handy while developing: `__wt.step(20)` fast-forwards the simulation 20 s
  // and `__wt.frame()` renders one frame on demand.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const step = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) worldSource().step(1 / 30)
    }
    Object.assign(window, { __wt: { world, cam, store: useStore, step, frame: () => advance(performance.now()), info: gl.info } })
  }, [advance, gl])

  // A still of the scene: render a frame and read it back before the buffer is cleared.
  useEffect(() => {
    registerCapture(() => {
      advance(performance.now())
      return gl.domElement.toDataURL('image/png')
    })
    return () => registerCapture(null)
  }, [advance, gl])

  useFrame((_, dt) => {
    recordFrame(dt, gl.info.render.calls, gl.info.render.triangles)
    const source = worldSource()
    if (source.live) {
      // A backend keeps its own time: the picture has to cover real elapsed
      // time even when frames are slow or the tab was asleep, so take as many
      // fixed steps as it takes (bounded, so a long sleep cannot stall a frame).
      for (let left = Math.min(dt, 3); left > 1e-4; left -= 0.1) source.step(Math.min(0.1, left))
    } else {
      // The demo owns its time; faster rates just run whole extra steps.
      for (let i = useStore.getState().speed; i > 0; i--) source.step(dt)
    }
    recordHistory()
    acc.current += dt
    if (acc.current > 0.2) {
      acc.current = 0
      useStore.getState().bump()
    }
  })
  return null
}

/** Backdrop and distance haze, in the colour open ground takes under the current light. */
function Backdrop() {
  const theme = useStore((s) => s.theme)
  const color = useMemo(() => horizonColor(theme), [theme])
  return (
    <>
      <color attach="background" args={[color]} />
      {/* the camera rig sets the haze range for the active lens */}
      <fog attach="fog" args={[color, 1e5, 2e5]} />
    </>
  )
}

/** The yard and everything in it, or, once a building has been entered, the hall of that building. */
function World() {
  const inside = useStore((s) => s.inside)
  return (
    <>
      {/* The yard stays mounted while indoors, so it is exactly as it was left. */}
      <group visible={!inside}>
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
      </group>
      {inside ? <InteriorScene key={inside} id={inside} /> : <Overlays />}
    </>
  )
}

export function WarehouseScene() {
  return (
    <Canvas
      shadows="percentage"
      flat
      dpr={[1, 1.75]}
      camera={{ fov: FOV, near: 5, far: 4000, position: [300, 230, 300] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => {
        // a click on open ground clears the selection — unless it ended a pan
        if (performance.now() - cam.dragEndedAt > 250) useStore.getState().select(null)
      }}
    >
      <Backdrop />
      <SimDriver />
      <CameraRig />
      <World />
    </Canvas>
  )
}
