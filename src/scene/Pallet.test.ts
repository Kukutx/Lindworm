import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type * as THREE from 'three'

// The scene's materials paint their textures on a page's canvas; one plain material stands in for them.
vi.mock('./materials', async (original) => {
  const { MeshBasicMaterial } = await import('three')
  const plain = new MeshBasicMaterial()
  return { ...(await original<typeof import('./materials')>()), mats: () => ({ vc: plain }) }
})

// What react-three-fiber keeps on each object it draws: the pointer handlers it calls for it.
type Drawn = THREE.Object3D & { __r3f?: { handlers: Record<string, (e: unknown) => void> } }

describe('a staged pallet in the yard', () => {
  it('is picked from the location pin over it as from the pallet itself, and shows the pointer there too', async () => {
    const { createRoot, act, extend } = await import('@react-three/fiber')
    // What the Canvas does for a page: three's objects as elements, and React told it is under test.
    extend((await import('three')) as unknown as Parameters<typeof extend>[0])
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    // A desktop window, which a pick frames the view for.
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    const { primeWorld } = await import('../sim/simulation')
    const { world } = await import('../sim/world')
    const { useStore } = await import('../store/useStore')
    const { Pallet } = await import('./Pallet')
    primeWorld()
    const data = world.pallets.find((p) => p.pin)!
    // Drawn without a page: a canvas and a renderer that draw nothing, and no frames.
    const canvas = { style: {}, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement
    const gl = { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1, dispose() {}, shadowMap: {}, domElement: canvas }
    const root = createRoot(canvas)
    let scene: THREE.Scene | undefined
    await act(async () => {
      await root.configure({ gl: gl as never, frameloop: 'never', events: undefined, size: { width: 800, height: 600, top: 0, left: 0 } })
      scene = root.render(createElement(Pallet, { data, index: 0 })).getState().scene
    })
    // The pallet, and the pin above it.
    const [pallet, pin] = scene!.children as Drawn[]
    expect(pallet.type).toBe('Mesh')
    expect(pin.type).toBe('Group')
    expect(pin.position.y).toBeGreaterThan(pallet.position.y)
    const event = { delta: 0, stopPropagation() {} }
    for (const [name, picked] of [
      ['pallet', pallet],
      ['pin', pin],
    ] as const) {
      useStore.getState().select(null)
      useStore.getState().setHover(null)
      const on = picked.__r3f!.handlers
      on.onPointerOver(event)
      expect(useStore.getState().hover, name).toEqual({ kind: 'pallet', id: data.id })
      on.onPointerOut(event)
      expect(useStore.getState().hover, name).toBeNull()
      on.onClick(event)
      expect(useStore.getState().selection, name).toEqual({ kind: 'pallet', id: data.id })
    }
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  })
})
