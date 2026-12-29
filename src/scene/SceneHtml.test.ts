import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'

// The canvas's state as SceneHtml reads it, and drei's Html drawn as a plain element.
const canvas = vi.hoisted(() => ({ events: { connected: undefined as unknown } }))
vi.mock('@react-three/fiber', () => ({ useThree: (pick: (s: typeof canvas) => unknown) => pick(canvas) }))
vi.mock('@react-three/drei', async () => {
  const { createElement } = await import('react')
  return { Html: ({ children }: { children?: unknown }) => createElement('div', { 'data-html': '' }, children as never) }
})

// Every component of the app, as written.
const sources = import.meta.glob(['../**/*.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('HTML drawn in the scene', () => {
  // Loaded before this file by the tests' set-up, so without what is mocked above.
  beforeAll(() => {
    vi.resetModules()
  })

  it('is drawn only once the canvas has connected its events, and then as Html draws it', async () => {
    const { SceneHtml } = await import('./SceneHtml')
    const draw = () => renderToStaticMarkup(createElement(SceneHtml, null, createElement('b', null, 'FL-05')))
    canvas.events.connected = undefined
    expect(draw()).toBe('')
    canvas.events.connected = { tagName: 'DIV' }
    expect(draw()).toBe('<div data-html=""><b>FL-05</b></div>')
  })

  it('waits for the canvas to connect its events, so a pill drawn in its first frame is not lost (SceneHtml)', () => {
    const direct = Object.entries(sources)
      .filter(([file, text]) => !file.endsWith('/SceneHtml.tsx') && /<Html[\s>]/.test(text))
      .map(([file]) => file)
    expect(direct).toEqual([])
    // The pick's pill, the site plates and the hall's hover pill.
    for (const file of ['./Marker.tsx', './Overlays.tsx', '../domains/warehouse/scene/interior/InteriorScene.tsx']) expect(sources[file], file).toContain('<SceneHtml')
  })
})
