import { createElement } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type * as THREE from 'three'

// Draws a scene component from a fresh import of three.js and the scene: seconds on a busy machine, more than vitest's 5 s.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 })

// The scene's materials paint their textures on a page's canvas; one plain material stands in for them.
vi.mock('../../../scene/materials', async (original) => {
  const { MeshBasicMaterial } = await import('three')
  const plain = new MeshBasicMaterial()
  return { ...(await original<typeof import('../../../scene/materials')>()), mats: () => ({ vc: plain }) }
})

type At = { offsetX: number; offsetY: number }

describe('a staged pallet in the yard', () => {
  // Loaded before this file by the tests' set-up, so without what is mocked above.
  beforeAll(async () => {
    vi.resetModules()
    await import('../../../testing/warehouse')
  })

  it('is picked from the location pin over it as from the pallet itself, through the scene’s own pointer events', async () => {
    const { createRoot, act, extend, events } = await import('@react-three/fiber')
    const T = await import('three')
    // What the Canvas does for a page: three's objects as elements, and React told it is under test.
    extend(T as unknown as Parameters<typeof extend>[0])
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    // A desktop window, which a pick frames the view for.
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    const { primeWorld } = await import('../sim/simulation')
    const { world } = await import('../sim/world')
    const { useStore } = await import('../../../store/useStore')
    const { Pallet } = await import('./Pallet')
    primeWorld()
    const data = world.pallets.find((p) => p.pin)!
    // Drawn without a page: a canvas that hands its pointer events to the scene, a renderer that draws nothing, no frames.
    const listeners: Record<string, ((e: unknown) => void)[]> = {}
    const canvas = {
      style: {},
      addEventListener(name: string, fn: (e: unknown) => void) {
        ;(listeners[name] ??= []).push(fn)
      },
      removeEventListener() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      hasPointerCapture: () => false,
    } as unknown as HTMLCanvasElement
    const gl = { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1, dispose() {}, shadowMap: {}, domElement: canvas }
    const [W, H] = [800, 600]
    const root = createRoot(canvas)
    let state: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined
    await act(async () => {
      await root.configure({ gl: gl as never, frameloop: 'never', events, size: { width: W, height: H, top: 0, left: 0 }, camera: { fov: 30, near: 0.1, far: 2000, position: [data.x + 9, 9, data.z + 9] } })
      state = root.render(createElement(Pallet, { data, index: 0 })).getState() as never
    })
    const { scene, camera } = state!
    camera.lookAt(data.x, 1, data.z)
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    // The pallet, and the pin above it.
    const [pallet, pin] = scene.children
    expect(pallet.type).toBe('Mesh')
    expect(pin.type).toBe('Group')
    const screen = (p: THREE.Vector3): At => {
      const v = p.clone().project(camera)
      return { offsetX: ((v.x + 1) / 2) * W, offsetY: ((1 - v.y) / 2) * H }
    }
    const onPin = screen(new T.Box3().setFromObject(pin).getCenter(new T.Vector3()))
    const box = new T.Box3().setFromObject(pallet)
    const onPallet = screen(new T.Vector3(box.max.x - 0.1, box.max.y - 0.05, box.max.z - 0.1))
    // Where the pointer is over the pin, only the pin is under it: it is the pin that is picked, not the pallet behind.
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((onPin.offsetX / W) * 2 - 1, -(onPin.offsetY / H) * 2 + 1), camera)
    const hits = ray.intersectObjects(scene.children, true).map((h) => (h.object.parent === pin ? 'pin' : h.object === pallet ? 'pallet' : h.object.type))
    expect(hits[0]).toBe('pin')
    expect(hits).not.toContain('pallet')

    const fire = (name: string, at: At) => {
      for (const fn of listeners[name] ?? []) fn({ type: name, pointerId: 1, button: 0, target: canvas, ...at })
    }
    const hover = () => useStore.getState().hover
    const picked = { kind: 'pallet', id: data.id }
    fire('pointermove', onPallet)
    expect(hover(), 'over the pallet').toEqual(picked)
    fire('pointermove', { offsetX: 5, offsetY: 5 })
    expect(hover(), 'away').toBeNull()
    fire('pointermove', onPin)
    expect(hover(), 'over the pin').toEqual(picked)
    fire('pointermove', { offsetX: 5, offsetY: 5 })
    expect(hover(), 'away again').toBeNull()
    // A click on the pin picks the pallet; one that ends a drag from it does not.
    useStore.getState().select(null)
    fire('pointerdown', onPin)
    fire('pointerup', onPin)
    fire('click', onPin)
    expect(useStore.getState().selection, 'a click on the pin').toEqual(picked)
    useStore.getState().select(null)
    const dragged = { offsetX: onPin.offsetX + 20, offsetY: onPin.offsetY }
    fire('pointerdown', onPin)
    fire('pointerup', dragged)
    fire('click', dragged)
    expect(useStore.getState().selection, 'a drag from the pin').toBeNull()
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  })

  it('is named above its pin when picked or pointed at, not over it', async () => {
    const { PIN_TOP } = await import('./Pallet')
    const { PALLET_SIZE, pinGeo } = await import('./models')
    const { PRODUCTS } = await import('../data/catalog')
    const { primeWorld } = await import('../sim/simulation')
    const { world } = await import('../sim/world')
    const { poseOf } = await import('../sim/view')
    primeWorld()
    const data = world.pallets.find((p) => p.pin)!
    const top = PALLET_SIZE[PRODUCTS[data.product].look][1]
    // The pin's highest point: its group 0.28 m over the pallet, bobbing up to 0.14 + 0.13 m, the pin drawn 1.42 times its size.
    const geo = pinGeo()
    geo.computeBoundingBox()
    const reach = 0.28 + 0.14 + 0.13 + geo.boundingBox!.max.y * 1.42
    expect(reach).toBeLessThanOrEqual(PIN_TOP)
    expect(reach).toBeGreaterThan(PIN_TOP - 0.1)
    // The pill's anchor (Marker: the pose's foot, its height, 0.25 m, and the lift the highlight gives a flagged pallet).
    type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
    const fs = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }).process.getBuiltinModule('node:fs')
    const marker = fs.readFileSync(new URL('../../../scene/Marker.tsx', import.meta.url), 'utf8')
    const overlays = fs.readFileSync(new URL('../../../scene/Overlays.tsx', import.meta.url), 'utf8')
    expect(marker).toContain('anchor.current.position.set(at.x, at.y + h + 0.25 + lift, at.z)')
    expect(overlays).toContain('const lift = domain().liftOf?.(target) ?? 0')
    const { warehouse } = await import('../index')
    const lift = warehouse.liftOf!({ kind: 'pallet', id: data.id })
    expect(warehouse.liftOf!({ kind: 'pallet', id: world.pallets.find((p) => !p.pin)!.id })).toBe(0)
    expect(overlays).toContain('lift={lift} />')
    const pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
    expect(poseOf({ kind: 'pallet', id: data.id }, pose)).toBe(true)
    expect(pose.y + pose.h + 0.25 + lift).toBeGreaterThanOrEqual(top + PIN_TOP)
  })
})
