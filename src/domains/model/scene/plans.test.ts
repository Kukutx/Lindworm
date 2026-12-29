import { MeshBasicMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { OneMesh } from './oneMesh'

// The real ones paint on canvases, which a test has none of.
vi.mock('../../../scene/materials', async (original) => ({ ...(await original<object>()), mats: () => ({ vc: new MeshBasicMaterial() }) }))

describe('parts with each thing’s own outline', () => {
  it('come and go as their formula and the pick say, though nothing has moved', async () => {
    const { readModel } = await import('../../../twin/model')
    const { Twin } = await import('../twin')
    const { Plans } = await import('./plans')
    const { useStore } = await import('../../../store/useStore')
    const { model, problems } = readModel({
      id: 'm',
      title: 'M',
      places: [{ id: 'A', name: 'A', origin: [0, 0], size: [100, 100] }],
      types: { field: { label: 'Field', size: [10, 1, 10], properties: { wet: { label: 'Wet', kind: 'flag', initial: false } }, parts: [{ shape: 'plan', size: [1] }, { shape: 'plan', size: [2], when: 'wet' }, { shape: 'plan', size: [3], picked: true }] } },
      entities: [{ id: 'F', type: 'field', place: 'A', outline: [[0, 0], [30, 0], [30, 10]] }],
    })
    expect(problems).toEqual([])
    const twin = new Twin(model!)
    const plans = new Plans(twin, 'field')
    const drawn = () => {
      for (let i = 0; i < 3; i++) plans.update(0.3)
      return plans.group.children.map((mesh) => (mesh as OneMesh).isShown(0))
    }
    expect(drawn()).toEqual([true, false, false])
    twin.state.entities.get('F')!.properties.wet = true
    twin.state.touch()
    useStore.setState({ selection: { kind: 'field', id: 'F' } })
    expect(drawn()).toEqual([true, true, true])
    twin.state.entities.get('F')!.properties.wet = false
    twin.state.touch()
    useStore.setState({ selection: null })
    expect(drawn()).toEqual([true, false, false])
  })
})
