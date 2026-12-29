import * as THREE from 'three'
import type { PartModel, TwinModel } from '../../../twin/model'

/**
 * Bodies drawn elsewhere: the glTF files a model names, each baked into one geometry with its colours in its corners, so
 * that a thing with such a body is drawn like any other, all of its type at once. What is used of a file is its solids
 * and the plain colours of their materials; pictures, lights, bones and movement are not.
 */

/** Seconds a file may take, and the most corners it may have: past it one body costs more than the rest of the scene. */
const PATIENCE_MS = 20_000
const MOST_CORNERS = 300_000

const loaded = new Map<string, THREE.BufferGeometry>()
/** The body in a file; undefined where it could not be used. */
export const meshOf = (file: string | undefined) => (file === undefined ? undefined : loaded.get(file))

export const filesOf = (model: TwinModel): string[] => {
  const parts: PartModel[] = [...Object.values(model.types).flatMap((t) => t.parts ?? []), ...model.places.flatMap((p) => p.structures ?? [])]
  return [...new Set(parts.flatMap((p) => (p.shape === 'mesh' && p.file ? [p.file] : [])))]
}

/** Loads what a model draws with, from beside it. One that cannot be used is said, and a plain box stands in for it. */
export async function loadMeshes(model: TwinModel, base: string): Promise<void> {
  loaded.clear()
  await Promise.all(
    filesOf(model).map(async (file) => {
      try {
        const res = await fetch(new URL(file, base), { signal: AbortSignal.timeout(PATIENCE_MS) })
        if (!res.ok) throw new Error(`it answered ${res.status}`)
        loaded.set(file, await readMesh(await res.arrayBuffer()))
      } catch (error) {
        console.error(`[waretrack] the shape ${file} cannot be used, so a box stands for it: ${(error as Error).message}`)
      }
    }),
  )
}

/** Lists each triangle's corners the other way round. */
function turnOver(geometry: THREE.BufferGeometry) {
  for (const { array } of Object.values(geometry.attributes)) {
    for (let i = 3; i < array.length; i += 9) {
      for (let k = i; k < i + 3; k++) [array[k], array[k + 3]] = [array[k + 3], array[k]]
    }
  }
}

/** Reads a glTF file into one geometry: its foot's middle at the origin, its longest side 1. */
export async function readMesh(data: ArrayBuffer): Promise<THREE.BufferGeometry> {
  const [{ GLTFLoader }, { mergeGeometries }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/utils/BufferGeometryUtils.js')])
  const manager = new THREE.LoadingManager()
  // A file has all it needs in it; one that asks for something from elsewhere does not get to.
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'))
  const { scene } = await new GLTFLoader(manager).parseAsync(data, '')
  scene.updateMatrixWorld(true)
  const parts: THREE.BufferGeometry[] = []
  let corners = 0
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    if (!flat.attributes.normal) flat.computeVertexNormals()
    const n = flat.attributes.position.count
    if ((corners += n) > MOST_CORNERS) throw new Error(`more than ${MOST_CORNERS / 3} triangles`)
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial
    const own = flat.attributes.color as THREE.BufferAttribute | undefined
    const { r, g, b } = material.color ?? new THREE.Color(1, 1, 1)
    const colors = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      colors[i * 3] = r * (own ? own.getX(i) : 1)
      colors[i * 3 + 1] = g * (own ? own.getY(i) : 1)
      colors[i * 3 + 2] = b * (own ? own.getZ(i) : 1)
    }
    const out = new THREE.BufferGeometry()
    // Made plain numbers: a file may have them packed, and packed differently from part to part.
    for (const name of ['position', 'normal']) {
      const from = flat.attributes[name]
      const to = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) to.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3)
      out.setAttribute(name, new THREE.BufferAttribute(to, 3))
    }
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    out.applyMatrix4(mesh.matrixWorld)
    // A body that is another's mirror image has its triangles the wrong way round, and would be seen from inside.
    if (mesh.matrixWorld.determinant() < 0) turnOver(out)
    parts.push(out)
    flat.dispose()
  })
  if (!parts.length) throw new Error('there is nothing solid in it')
  const whole = mergeGeometries(parts)!
  whole.computeBoundingBox()
  const { min, max } = whole.boundingBox!
  const side = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) || 1
  whole.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2).scale(1 / side, 1 / side, 1 / side)
  whole.computeBoundingBox()
  return whole
}
