import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The hospital, shown in a window of a size, with its patients come and gone for a while. */
async function open(w = 1440, h = 900, search = '') {
  vi.resetModules()
  vi.stubGlobal('window', { innerWidth: w, innerHeight: h, addEventListener: () => {}, location: { search }, matchMedia: (q: string) => ({ matches: w < 760 && q.includes('max-width'), addEventListener: () => {} }) })
  const { setDomain } = await import('../../domain')
  const { modelDomain } = await import('./index')
  const { readModel } = await import('../../twin/model')
  const { MODELS } = await import('./load')
  const { useStore, floorShown, openView } = await import('../../store/useStore')
  const { cam } = await import('../../scene/camera')
  const { createHostApi } = await import('../../embed/bridge')
  const { callTool, tools } = await import('../../embed/tools')
  const { parseView, formatView } = await import('../../app/urlState')
  const shown = modelDomain(readModel((await MODELS.hospital()).default).model!)
  setDomain(shown)
  shown.runtime.start()
  shown.runtime.step(10)
  shown.runtime.observe()
  openView({})
  return { shown, useStore, floorShown, openView, cam, api: createHostApi().api, callTool, tools, parseView, formatView }
}
beforeEach(() => vi.stubGlobal('requestAnimationFrame', () => 0))
afterEach(() => vi.unstubAllGlobals())

describe('a building with storeys', () => {
  it('opens at the one its model names, and shows another, or all of it, as asked', async () => {
    const { floorShown, api } = await open()
    expect(floorShown('MAIN')).toBe('G')
    expect(api.getState().view.floor).toBe('G')
    expect(api.showFloor('MAIN', '1')).toBe(true)
    expect(floorShown('MAIN')).toBe('1')
    expect(api.showFloor('MAIN', null)).toBe(true)
    expect(floorShown('MAIN')).toBeNull()
    for (const [site, floor] of [['MAIN', '7'], ['BASE', '1'], ['BASE', null], ['nowhere', null]] as const) expect(api.showFloor(site, floor), `${site} ${floor}`).toBe(false)
    expect(api.getState().sites.find((s) => s.id === 'MAIN')).toMatchObject({ floors: [{ id: 'G' }, { id: '1' }, { id: '2' }] })
  })

  it('shows all of it in the network, and where the network is left, the storey it showed', async () => {
    const { useStore, floorShown } = await open()
    useStore.getState().showFloor('MAIN', '2')
    useStore.getState().goOverview()
    expect(floorShown('MAIN')).toBeNull()
    useStore.getState().goToSite('MAIN')
    expect(floorShown('MAIN')).toBe('2')
  })

  it('says where a spot is by what is on the storey shown, not by what is under it', async () => {
    const { shown, api } = await open()
    const kinds = () => new Set(shown.landmarks!().filter((ref) => shown.siteOf(ref) === 'MAIN').map(({ kind }) => kind))
    expect(kinds()).toContain('bay')
    expect(kinds()).not.toContain('bed')
    api.showFloor('MAIN', '1')
    expect(kinds()).toContain('bed')
    expect(kinds()).not.toContain('bay')
    api.showFloor('MAIN', null)
    expect([...kinds()]).toEqual(expect.arrayContaining(['bay', 'bed']))
  })

  it('shows the storey a pick is on, lists what is on the one shown, and lets go of a pick that is on another', async () => {
    const { shown, useStore, floorShown } = await open()
    const count = (key: string) => shown.tabs(['MAIN']).find((tab) => tab.key === key)?.count
    expect(count('bay')).toBe(8)
    expect(count('bed')).toBeUndefined()
    useStore.getState().select({ kind: 'bed', id: 'BED-01' })
    expect(floorShown('MAIN')).toBe('1')
    expect(count('bed')).toBe(16)
    expect(count('bay')).toBeUndefined()
    useStore.getState().showFloor('MAIN', 'G')
    expect(useStore.getState().selection).toBeNull()
  })

  it('is said by a link where it is not the one it opens at', async () => {
    const { parseView, formatView, openView, floorShown } = await open()
    expect(parseView('?site=MAIN&floor=2')).toMatchObject({ site: 'MAIN', floor: '2' })
    expect(formatView({ site: 'MAIN', floor: '2' }, '')).toContain('floor=2')
    openView(parseView('?site=MAIN&floor=2'))
    expect(floorShown('MAIN')).toBe('2')
    openView(parseView('?site=MAIN&floor=all'))
    expect(floorShown('MAIN')).toBeNull()
    openView(parseView('?site=MAIN&floor=99'))
    expect(floorShown('MAIN')).toBeNull()
  })

  it('leaves out of the scene the kinds a link or the host names, until one of them is picked', async () => {
    const { api } = await open()
    const { useStore, openView } = await import('../../store/useStore')
    const { parseView, formatView } = await import('../../app/urlState')
    expect(parseView('?hide=bay,dragon')).toEqual({ hide: ['bay'] })
    openView(parseView('?hide=bay'))
    expect(api.getState().view.hidden).toEqual(['bay'])
    expect(api.hide(['bay', 'dragon'])).toBe(false)
    expect(api.hide(['bay', 'patient'])).toBe(true)
    expect(formatView({ hide: useStore.getState().hidden })).toBe('?hide=bay,patient')
    api.select({ kind: 'theatre', id: 'TABLE-1' })
    expect(api.getState().view.hidden).toEqual(['bay', 'patient'])
    const bay = api.getState() as unknown as { entities: { id: string; type: string }[] }
    api.select({ kind: 'bay', id: bay.entities.find((e) => e.type === 'bay')!.id })
    expect(api.getState().view.hidden).toEqual(['patient'])
    api.hide([])
  })

  it('is a tool for an assistant, told which there are', async () => {
    const { tools, callTool, floorShown, api } = await open()
    expect(tools().find((tool) => tool.name === 'show_floor')!.description).toContain('MAIN: G (')
    expect(await callTool(api, 'show_floor', { site: 'MAIN', floor: '1' })).toMatchObject({ ok: true })
    expect(floorShown('MAIN')).toBe('1')
    expect(await callTool(api, 'show_floor', { site: 'MAIN', floor: '4' })).toMatchObject({ ok: false })
  })

  it('is as high as its storeys reach, though nothing stands around them', async () => {
    const { placeOf } = await import('./frame')
    const wall = { shape: 'box' as const, size: [1, 3, 1] }
    const floors = [{ id: 'G', name: 'Ground', y: 0 }, { id: '9', name: 'Ninth', y: 36, structures: [wall] }]
    const place = { id: 'T', name: 'Tower', origin: [0, 0] as [number, number], size: [20, 20] as [number, number], floors }
    expect(placeOf(place, 'Tower').bounds.s[1]).toBe(39)
    expect(placeOf(place, 'Tower', floors[1]).bounds.s[1]).toBe(3)
  })

  it('stands whole in the room the panels leave, on every size of desktop', async () => {
    for (const [w, h] of [[1440, 900], [1920, 1080], [1280, 720], [1024, 768], [2560, 1080]]) {
      const { shown, cam } = await open(w, h)
      const { frameScale, FOV, ELEVATION } = await import('../../scene/camera')
      const { uiScale } = await import('../../app/layout')
      const place = shown.place('MAIN')
      const { c, s } = place.bounds
      const px = cam.gzoom * frameScale(w, h)
      const distance = h / (2 * px * Math.tan((FOV * Math.PI) / 360))
      const [sin, cos] = [Math.sin(cam.gaz), Math.cos(cam.gaz)]
      const ui = uiScale(w, undefined, h)
      for (const i of [-0.5, 0.5])
        for (const k of [-0.5, 0.5]) {
          const [dx, dz] = [place.origin[0] + c[0] + i * s[0] - cam.gx, place.origin[1] + c[2] + k * s[2] - cam.gz]
          const [across, toward] = [dx * cos - dz * sin, dx * sin + dz * cos]
          const scale = distance / (distance - toward * Math.cos(ELEVATION))
          const [x, y] = [w / 2 + across * px * scale, h / 2 + toward * Math.sin(ELEVATION) * px * scale]
          const at = `${w}x${h} ${i} ${k}: ${Math.round(x)}, ${Math.round(y)}`
          expect(x, at).toBeGreaterThan(31 * ui)
          expect(x, at).toBeLessThan(w - 400 * ui)
          expect(y, at).toBeGreaterThan(64 * ui)
          expect(y, at).toBeLessThan(h)
        }
    }
  })
})
