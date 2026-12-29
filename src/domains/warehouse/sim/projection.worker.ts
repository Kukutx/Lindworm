import type { Json, ProjectionRequest } from '../../../domain'
import { setUpSites, type SiteSettings } from '../setUp'
import { project } from './project'

/** The yard's what-if away from the page: this worker has a world of its own, set up as the page's is. */
export type Asked = { id: number; settings: SiteSettings; frame: Json; authority: 'local' | 'remote'; request: ProjectionRequest }
export type Answered = { id: number; answer: ReturnType<typeof project> } | { id: number; error: string }

const scope = globalThis as unknown as { onmessage: (e: MessageEvent<Asked>) => void; postMessage(message: Answered): void }

let ready = false
scope.onmessage = async ({ data: { id, settings, frame, authority, request } }) => {
  try {
    if (!ready) setUpSites(settings)
    ready = true
    const { world } = await import('./world')
    world.authority = authority
    scope.postMessage({ id, answer: project(frame, request) })
  } catch (error) {
    scope.postMessage({ id, error: String(error) })
  }
}
