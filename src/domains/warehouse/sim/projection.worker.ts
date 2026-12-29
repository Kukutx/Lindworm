import { answerWith } from '../../../app/worker'
import type { Json, ProjectionRequest } from '../../../domain'
import { setUpSites, type SiteSettings } from '../setUp'
import { project } from './project'
import { world } from './world'

/** The yard's what-if away from the page: this worker has a world of its own, set up as the page's is. */
export type Question = { settings: SiteSettings; frame: Json; authority: 'local' | 'remote'; request: ProjectionRequest }

answerWith(({ settings, frame, authority, request }: Question) => {
  setUpSites(settings)
  world.authority = authority
  return project(frame, request)
})
