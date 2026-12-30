import { describe, expect, it } from 'vitest'
import { domain, setDomain } from '../domain'
import { formatView, linkedPick, parseView, trySelect } from './urlState'

describe('view in the URL', () => {
  it('reads every parameter it knows', () => {
    expect(parseView('?site=WH-03&tab=timeline&lens=iso&lang=zh&theme=dark&tour=1')).toEqual({ site: 'WH-03', tab: 'timeline', lens: 'isometric', lang: 'zh', theme: 'dark', tour: true })
    expect(parseView('?view=network')).toEqual({ network: true })
    expect(parseView('?inside=WH-02')).toEqual({ inside: 'WH-02' })
    expect(parseView('?select=truck:TRK-2148')).toEqual({ select: { kind: 'truck', id: 'TRK-2148' } })
    // dock ids contain a colon and a space of their own
    expect(parseView('?select=dock:WH-01:Bay+1')).toEqual({ select: { kind: 'dock', id: 'WH-01:Bay 1' } })
  })

  it('ignores what it does not understand', () => {
    expect(parseView('?site=WH-99&tab=settings&lens=fisheye&lang=F!&theme=sepia&select=dragon:1&inside=moon&select=truck')).toEqual({})
    expect(parseView('')).toEqual({})
    // A language code is carried as it is; whether the deployment has that language is decided where it is applied.
    expect(parseView('?lang=ja')).toEqual({ lang: 'ja' })
    expect(parseView('?lang=pt-BR')).toEqual({ lang: 'pt-BR' })
  })

  it('writes only what differs from the default view', () => {
    expect(formatView({ site: 'WH-01', tab: 'docks', lens: 'perspective' })).toBe('')
    expect(formatView({ site: 'WH-04' })).toBe('?site=WH-04')
    expect(formatView({ site: 'WH-04', network: true })).toBe('?view=network')
    expect(formatView({ site: 'WH-02', inside: 'WH-02', lens: 'isometric' })).toBe('?lens=iso&inside=WH-02')
    // a selection already says which site
    expect(formatView({ site: 'WH-03', select: { kind: 'truck', id: 'TRK-2148' } })).toBe('?select=truck:TRK-2148')
    expect(formatView({ select: { kind: 'truck', id: '-3_0/17' } })).toBe('?select=truck:-3_0/17')
  })

  it('leaves other parameters alone and never writes language or theme', () => {
    expect(formatView({ site: 'WH-02' }, '?source=live&ui=compact&lang=zh&site=WH-05&select=truck:OLD')).toBe('?source=live&ui=compact&lang=zh&site=WH-02')
    expect(formatView({ site: 'WH-01', lang: 'zh', theme: 'dark' })).toBe('')
  })

  it('round-trips a view', () => {
    const views = [{ site: 'WH-05' as const, tab: 'trucks' as const }, { network: true }, { select: { kind: 'dock' as const, id: 'WH-04:Out 2' } }, { inside: 'WH-03' as const, lens: 'isometric' as const }]
    for (const view of views) expect(parseView(formatView(view))).toEqual(view)
  })
})

describe('a linked selection', () => {
  const truck = { kind: 'truck', id: 'TRK-2127' } as const

  it('waits while a linked hall is entered, as stepping in clears any pick, then is made', () => {
    const made: string[] = []
    const select = (ref: { id: string }) => (made.push(ref.id), true)
    expect(trySelect(truck, { veil: true, tick: 0 }, select)).toBe(truck)
    expect(made).toEqual([])
    expect(trySelect(truck, { veil: false, tick: 0 }, select)).toBeNull()
    expect(made).toEqual(['TRK-2127'])
  })

  it('one the world does not hold yet is tried again for a while, then given up', () => {
    expect(trySelect(truck, { veil: false, tick: 39 }, () => false)).toBe(truck)
    expect(trySelect(truck, { veil: false, tick: 40 }, () => false)).toBeNull()
  })

  it('is waited for as long as it is on its way', () => {
    const before = domain()
    let coming = true
    setDomain({ ...before, coming: () => coming })
    expect(trySelect(truck, { veil: false, tick: 400 }, () => false)).toBe(truck)
    coming = false
    expect(trySelect(truck, { veil: false, tick: 400 }, () => false)).toBeNull()
    setDomain(before)
  })

  it('is made once, though making it changes the store, which asks again at once', () => {
    let made = 0
    const asked: boolean[] = []
    const pick = linkedPick(truck, () => {
      made++
      // The store's listeners run inside the pick: here, this one again.
      asked.push(pick({ veil: false, tick: 1 }))
      return true
    })
    expect(pick({ veil: true, tick: 0 })).toBe(true)
    expect(pick({ veil: false, tick: 1 })).toBe(true)
    expect(made).toBe(1)
    // Asked again while it was being made, and after: the URL is the listener's again.
    expect(asked).toEqual([false])
    expect(pick({ veil: false, tick: 2 })).toBe(false)
    expect(linkedPick(null, () => true)({ veil: false, tick: 0 })).toBe(false)
  })
})
