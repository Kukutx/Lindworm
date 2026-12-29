import type { LucideIcon } from 'lucide-react'

/** Another thing this build can show, for whoever is looking around: a page of its own. */
export interface Example {
  id: string
  icon: LucideIcon
  label: () => string
  /** Its address, from the query string of the page left. */
  link: (search: string) => string
}

/** What the site picker offers beside the sites; empty where someone has said what this view shows. Set once, at start-up. */
export let examples: readonly Example[] = []
export const setExamples = (list: readonly Example[]) => void (examples = list)
