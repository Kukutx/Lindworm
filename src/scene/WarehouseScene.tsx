import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SITE_ORDER } from '../data/sites'
import { config } from '../app/config'
import { recordHistory } from '../sim/history'
import { recordTrend } from '../sim/trend'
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
import { Governor, display, dprRange, onScreenNow } from './quality'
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
  const scene = useThree((s) => s.scene)

  // Handy while developing: `__wt.step(20)` fast-forwards the simulation 20 s
  // and `__wt.frame()` renders one frame on demand.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const step = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) worldSource().step(1 / 30)
    }
    /**
     * Renders `frames` frames back to back and waits for the GPU after each, so
     * the figure is the real cost of a frame and not the browser's pacing. It
     * works the same in a throttled background tab.
     */
    const bench = (frames = 120) => {
      const context = gl.getContext()
      const t0 = performance.now()
      for (let i = 0; i < frames; i++) {
        advance(t0 + i * 16.667)
        context.finish()
      }
      const ms = (performance.now() - t0) / frames
      return { msPerFrame: +ms.toFixed(2), fps: Math.round(1000 / ms), calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, dpr: gl.getPixelRatio() }
    }
    Object.assign(window, { __wt: { world, cam, store: useStore, step, frame: () => advance(performance.now()), bench, gl, scene, info: gl.info } })
  }, [advance, gl, scene])

  // A lost graphics context (driver reset, GPU switch) is not the end: say so,
  // let the browser restore it, and carry on. Without preventDefault it stays lost.
  useEffect(() => {
    const el = gl.domElement
    const lost = (e: Event) => {
      e.preventDefault()
      useStore.setState({ graphics: 'lost' })
    }
    const restored = () => useStore.setState({ graphics: 'ok' })
    el.addEventListener('webglcontextlost', lost)
    el.addEventListener('webglcontextrestored', restored)
    return () => {
      el.removeEventListener('webglcontextlost', lost)
      el.removeEventListener('webglcontextrestored', restored)
    }
  }, [gl])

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
    recordTrend()
    acc.current += dt
    if (acc.current > 0.2) {
      acc.current = 0
      useStore.getState().bump()
    }
  })
  return null
}

/**
 * Sets the rendering tier, and in `auto` mode lets the governor choose it
 * from how long frames are actually taking on this device. The canvas takes
 * its pixel-ratio cap from the tier (see `WarehouseScene`), the lights their
 * shadow map.
 */
function QualityRig() {
  const governor = useMemo(() => {
    // The dev-only `?bg` switch pumps frames unevenly in a hidden tab, which says nothing about the device.
    const unjudged = import.meta.env.DEV && new URLSearchParams(location.search).has('bg') && !new URLSearchParams(location.search).has('quality')
    return config.quality === 'auto' && !unjudged ? new Governor('high', 'high', display.refreshHz) : null
  }, [])

  useEffect(() => {
    if (config.quality !== 'auto') useStore.setState({ tier: config.quality })
  }, [])
  useFrame((_, dt) => {
    const next = governor?.frame(dt)
    if (next) useStore.setState({ tier: next })
  })
  return null
}

/**
 * True while any part of the element is on screen. A view that has been
 * scrolled away, or sits in a hidden tab of its host, should cost nothing.
 */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null)
  const [onScreen, setOnScreen] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => setOnScreen(onScreenNow(entries)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, onScreen] as const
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

/** Longest the picture may have stood still before a backend is asked for everything again. */
const STALE_AFTER = 5000

export function WarehouseScene() {
  const [wrap, onScreen] = useOnScreen<HTMLDivElement>()
  // The tier's pixel-ratio cap is a prop of the canvas, so every render of the canvas keeps it.
  const tier = useStore((s) => s.tier)
  // The dev-only `?bg` switch exists to keep rendering while hidden, so it wins.
  const running = onScreen || new URLSearchParams(location.search).has('bg')
  const pausedAt = useRef(0)
  useEffect(() => {
    if (!running) pausedAt.current = performance.now()
    else if (pausedAt.current && performance.now() - pausedAt.current > STALE_AFTER) worldSource().resync?.()
  }, [running])

  return (
    <div ref={wrap} className="h-full w-full">
    <Canvas
      frameloop={running ? 'always' : 'never'}
      shadows="percentage"
      flat
      dpr={dprRange(tier)}
      camera={{ fov: FOV, near: 5, far: 4000, position: [300, 230, 300] }}
      // A stencil for a pick seen through what hides it (Marker.tsx).
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: true }}
      onPointerMissed={() => {
        // a click on open ground clears the selection — unless it ended a pan
        if (performance.now() - cam.dragEndedAt > 250) useStore.getState().select(null)
      }}
    >
      <Backdrop />
      <QualityRig />
      <SimDriver />
      <CameraRig />
      <World />
    </Canvas>
    </div>
  )
}
