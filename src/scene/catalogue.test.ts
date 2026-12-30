import { expect, it } from 'vitest'
import * as THREE from 'three'
import { CATALOGUE } from './catalogue'

const sources = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true })
/** Elements of SVG that have a namesake in three.js. */
const DRAWN = ['line', 'path']

it('names every three.js element the scenes use, and none they do not', () => {
  const used = new Set<string>()
  for (const source of Object.values(sources))
    for (const [, name] of source.matchAll(/<([a-z][A-Za-z0-9]*)[\s/>]/g)) {
      const own = name[0].toUpperCase() + name.slice(1)
      if (own in THREE && !DRAWN.includes(name)) used.add(own)
    }
  expect(Object.keys(CATALOGUE).sort()).toEqual([...used].sort())
})
