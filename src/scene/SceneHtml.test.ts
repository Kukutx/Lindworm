import { describe, expect, it } from 'vitest'

// Every component of the app, as written.
const sources = import.meta.glob(['../**/*.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('HTML drawn in the scene', () => {
  it('waits for the canvas to connect its events, so a pill drawn in its first frame is not lost (SceneHtml)', () => {
    const direct = Object.entries(sources)
      .filter(([file, text]) => !file.endsWith('/SceneHtml.tsx') && /<Html[\s>]/.test(text))
      .map(([file]) => file)
    expect(direct).toEqual([])
    // The pick's pill, the site plates and the hall's hover pill.
    for (const file of ['./Marker.tsx', './Overlays.tsx', './interior/InteriorScene.tsx']) expect(sources[file], file).toContain('<SceneHtml')
  })
})
