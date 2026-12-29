import { BoxGeometry, Color, Matrix4, MeshBasicMaterial, Raycaster, Vector3, type BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { Kit } from '../../../scene/kit'
import { OneMesh } from './oneMesh'

const body = (w: number, h: number, d: number) => new Kit().add(new BoxGeometry(w, h, d), '#ffffff').build()
/** Two boxes of 36 corners each: a cube at the origin, a wide one ten metres along x. */
function two() {
  const mesh = new OneMesh([body(2, 2, 2), body(6, 2, 2)], new MeshBasicMaterial())
  mesh.place(1, new Matrix4().makeTranslation(10, 0, 0))
  return mesh
}
const down = (mesh: OneMesh, x: number, z = 0) => new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0)).intersectObject(mesh)
const uploaded = (mesh: OneMesh) => Object.values(mesh.geometry.attributes).forEach((a) => (a as BufferAttribute).clearUpdateRanges())
const ranges = (mesh: OneMesh, name: string) => (mesh.geometry.attributes[name] as BufferAttribute).updateRanges.map((r) => [r.start, r.count])

describe('many bodies in one mesh', () => {
  it('are each hit where they stand, turned and moved, and not once they are not shown', () => {
    const mesh = two()
    expect(down(mesh, 0).map((h) => [h.instanceId, h.point.y])).toEqual([[0, 1]])
    expect(down(mesh, 12.9).map((h) => h.instanceId)).toEqual([1])
    expect(down(mesh, 5)).toEqual([])
    mesh.place(1, new Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 0, 0))
    expect(down(mesh, 12.9)).toEqual([])
    expect(down(mesh, 10, 2.9).map((h) => h.instanceId)).toEqual([1])
    mesh.show(1, false)
    expect(down(mesh, 10, 2.9)).toEqual([])
    mesh.place(1, new Matrix4().makeTranslation(20, 0, 0))
    expect(down(mesh, 20)).toEqual([])
    mesh.show(1, true)
    expect(down(mesh, 20).map((h) => h.instanceId)).toEqual([1])
  })

  it('send the graphics card one stretch of what has changed, and nothing where nothing has', () => {
    const mesh = two()
    uploaded(mesh)
    mesh.paint(1, new Color(1, 0, 0))
    expect(ranges(mesh, 'color')).toEqual([[108, 108]])
    expect(mesh.geometry.attributes.color.getY(35)).toBe(1)
    expect(mesh.geometry.attributes.color.getY(36)).toBe(0)
    mesh.paint(0, new Color(0, 0, 1))
    expect(ranges(mesh, 'color')).toEqual([[0, 216]])
    // Moved without turning: the light falls on it as before.
    mesh.place(0, new Matrix4().makeTranslation(0, 0, 3))
    expect(ranges(mesh, 'position')).toEqual([[0, 108]])
    expect(ranges(mesh, 'normal')).toEqual([])
    mesh.place(0, new Matrix4().makeRotationY(1))
    expect(ranges(mesh, 'normal')).toEqual([[0, 108]])
  })

  it('draws nothing of a body that is not shown', () => {
    const mesh = two()
    mesh.show(0, false)
    const { position } = mesh.geometry.attributes
    expect(Array.from({ length: 36 }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)]).every((p) => p.every((v) => v === 0))).toBe(true)
    expect(position.getX(36)).not.toBe(0)
  })
})
