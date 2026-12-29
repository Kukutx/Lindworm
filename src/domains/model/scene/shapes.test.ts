import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PartModel, TwinModel } from '../../../twin/model'
import { loadMeshes, meshOf, readMesh } from './meshes'
import { bake } from './shapes'

/** A glTF file with one triangle in it, `size` wide and high, standing at x 10; its material is red. */
function glb(size: number, extra: Record<string, unknown> = {}): ArrayBuffer {
  const corners = new Float32Array([0, 0, 0, size, 0, 0, 0, size, 0])
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation: [10, 0, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [size, size, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
    ...extra,
  }
  const text = new TextEncoder().encode(JSON.stringify(json))
  const padded = Math.ceil(text.length / 4) * 4
  const out = new Uint8Array(12 + 8 + padded + 8 + 36)
  const view = new DataView(out.buffer)
  const words = [0x46546c67, 2, out.length, padded, 0x4e4f534a]
  words.forEach((w, i) => view.setUint32(i * 4, w, true))
  out.fill(32, 20, 20 + padded).set(text, 20)
  view.setUint32(20 + padded, 36, true)
  view.setUint32(24 + padded, 0x004e4942, true)
  out.set(new Uint8Array(corners.buffer), 28 + padded)
  return out.buffer
}
const box = (part: PartModel) => {
  const g = bake([part])!
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!
  return { min: min.toArray().map((n) => Math.round(n * 1e4) / 1e4 || 0), max: max.toArray().map((n) => Math.round(n * 1e4) / 1e4 || 0) }
}
/** The area seen from above. */
const plan = (part: PartModel) => {
  const g = bake([part])!
  const p = g.index ? g.toNonIndexed().attributes.position : g.attributes.position
  let sum = 0
  for (let i = 0; i < p.count; i += 3) {
    const cross = (p.getZ(i + 1) - p.getZ(i)) * (p.getX(i + 2) - p.getX(i)) - (p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i))
    if (cross > 0) sum += cross / 2
  }
  return sum
}

afterEach(() => vi.unstubAllGlobals())

describe('a prism', () => {
  const outline: [number, number][] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 8], [0, 8]]
  it('stands on the floor plan the model gives, the right way round, with its holes cut out', () => {
    expect(box({ shape: 'prism', size: [3], outline })).toEqual({ min: [0, 0, 0], max: [10, 3, 8] })
    expect(plan({ shape: 'prism', size: [3], outline })).toBeCloseTo(56, 4)
    // Whichever way round its corners are listed.
    expect(plan({ shape: 'prism', size: [3], outline: outline.toReversed() })).toBeCloseTo(56, 4)
    expect(plan({ shape: 'prism', size: [3], outline, holes: [[[1, 1], [3, 1], [3, 3], [1, 3]]] })).toBeCloseTo(52, 4)
  })
})

describe('a body from a file', () => {
  const model = { types: { a: { label: 'A', size: [2, 2, 2], parts: [{ shape: 'mesh', file: 'pump.glb', size: [2, 2, 2] }, { shape: 'mesh', file: 'gone.glb', size: [2, 2, 2] }] } }, places: [] } as unknown as TwinModel

  it('is fitted to its part’s size, on the floor, in its own colours', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: URL) => (asked.push(String(url)), String(url).endsWith('pump.glb') ? new Response(glb(500)) : new Response('', { status: 404 })))
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    await loadMeshes(model, 'https://plant.example/models/plant.json')
    expect(asked.toSorted()).toEqual(['https://plant.example/models/gone.glb', 'https://plant.example/models/pump.glb'])
    expect(box({ shape: 'mesh', file: 'pump.glb', size: [2, 4, 2] })).toEqual({ min: [-1, 0, 0], max: [1, 2, 0] })
    const colors = bake([{ shape: 'mesh', file: 'pump.glb', size: [2, 2, 2] }])!.attributes.color
    expect([colors.getX(0), colors.getY(0), colors.getZ(0)]).toEqual([1, 0, 0])
    // One that cannot be had is said, and a box stands for it.
    expect(said.mock.calls[0][0]).toMatch(/gone\.glb.*404/)
    expect(meshOf('gone.glb')).toBeUndefined()
    expect(box({ shape: 'mesh', file: 'gone.glb', size: [2, 2, 2] })).toEqual({ min: [-1, 0, -1], max: [1, 2, 1] })
    said.mockRestore()
  })

  it('that is a mirror image is still seen from outside', async () => {
    // The way the triangle faces, by the order of its corners.
    const facing = async (scale: number[]) => {
      const p = (await readMesh(glb(1, { nodes: [{ mesh: 0, scale }] }))).attributes.position
      return Math.sign((p.getX(1) - p.getX(0)) * (p.getY(2) - p.getY(0)) - (p.getY(1) - p.getY(0)) * (p.getX(2) - p.getX(0)))
    }
    expect([await facing([1, 1, 1]), await facing([-1, 1, 1]), await facing([-1, -1, 1])]).toEqual([1, 1, 1])
  })

  it('that has nothing solid in it, or is no such file, is refused', async () => {
    await expect(readMesh(glb(1, { nodes: [{}] }))).rejects.toThrow(/nothing solid/)
    await expect(readMesh(new TextEncoder().encode('hello there, not a model').buffer)).rejects.toThrow()
  })
})
