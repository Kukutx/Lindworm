// First: the words are chosen as the shell is read.
import './language'
import { setDomain } from '../domain'
import { warehouse } from '../domains/warehouse'
import { useStore } from '../store/useStore'

/**
 * Shows the warehouse, as the page does before it draws anything. Vitest runs this before each test file; a test that
 * starts again from fresh modules (`vi.resetModules()`) imports it again.
 */
setDomain(warehouse)
// A test that renders to a string reads the store as it was created, which is before any domain was shown.
Object.assign(useStore.getInitialState(), useStore.getState())
