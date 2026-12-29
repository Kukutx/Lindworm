import { describe, expect, it } from 'vitest'

/** Every module of the view as written, by its path from `src/`. */
const files = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sources = Object.entries(files).map(([path, text]) => [path.replace(/^\.\.\//, '').replace(/^\.\//, 'domain/'), text] as const)

/** What a module imports, types too, as paths from `src/`; packages as they are named. */
function importsOf(path: string, text: string) {
  return [...text.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(([, to]) => {
    if (!to.startsWith('.')) return to
    const parts = path.split('/').slice(0, -1)
    for (const step of to.split('/')) {
      if (step === '..') parts.pop()
      else if (step !== '.') parts.push(step)
    }
    return parts.join('/')
  })
}

const under = (folders: string[]) => sources.filter(([path]) => folders.some((folder) => path.startsWith(`${folder}/`)) || (folders.includes('') && !path.includes('/')))
const crossing = (from: (readonly [string, string])[], to: RegExp) => from.flatMap(([path, text]) => importsOf(path, text).filter((i) => to.test(i)).map((i) => `${path} imports ${i}`))

describe('the layers', () => {
  it('are read from the source as it is', () => {
    expect(sources.length).toBeGreaterThan(80)
    expect(importsOf('a/b/c.ts', "import x from '../d/e'\nimport './f'\nconst g = import('../../h')\nimport 'react'")).toEqual(['a/d/e', 'a/b/f', 'h', 'react'])
  })

  it('the shell knows no domain: only main.tsx, which loads the one to show', () => {
    const shell = under(['', 'app', 'components', 'domain', 'embed', 'hooks', 'i18n', 'scene', 'store']).filter(([path]) => path !== 'main.tsx')
    expect(shell.length).toBeGreaterThan(50)
    expect(crossing(shell, /^domains(\/|$)/)).toEqual([])
  })

  it('a domain knows no other', () => {
    for (const mine of new Set(under(['domains']).map(([path]) => path.split('/')[1]).filter((name) => !name.includes('.')))) {
      const others = crossing(under([`domains/${mine}`]), /^domains\//).filter((line) => !line.includes(`imports domains/${mine}`))
      expect(others, mine).toEqual([])
    }
  })

  it('the core of the twin runs anywhere: nothing of the page, of React or of three.js in it', () => {
    expect(crossing(under(['twin']), /^(?!twin\/)/)).toEqual([])
  })
})
