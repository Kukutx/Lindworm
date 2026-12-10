import { useSyncExternalStore } from 'react'
import { PHONE_QUERY } from '../app/layout'

const query = () => (typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null)

const subscribe = (changed: () => void) => {
  const q = query()
  q?.addEventListener('change', changed)
  return () => q?.removeEventListener('change', changed)
}

const snapshot = () => query()?.matches ?? false

/** Whether the window gets the phone layout (see app/layout.ts); follows rotation and resizing. */
export const usePhone = () => useSyncExternalStore(subscribe, snapshot, snapshot)
