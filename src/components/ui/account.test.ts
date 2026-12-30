import { afterEach, describe, expect, it } from 'vitest'
import { DEMO_USER, config } from '../../app/config'
import { domain, setDomain, type Domain } from '../../domain'
import { signedIn } from './account'
import '../../testing/warehouse'

const [before, user] = [domain(), config.user]
const as = (runtime: Partial<Domain['runtime']>) => setDomain({ ...before, runtime: { ...before.runtime, ...runtime } })
afterEach(() => {
  setDomain(before)
  config.user = user
})

describe('who is signed in', () => {
  it('is the invented person in a demo only', () => {
    config.user = DEMO_USER
    expect(signedIn()).toBe(DEMO_USER)
    as({ live: () => true })
    expect(signedIn()).toBeNull()
    as({ live: () => false, still: () => true })
    expect(signedIn()).toBeNull()
  })
  it('is whom the deployment names, whatever is shown', () => {
    config.user = { name: 'Alex Chen', role: 'Mayor' }
    as({ live: () => true })
    expect(signedIn()).toBe(config.user)
  })
})
