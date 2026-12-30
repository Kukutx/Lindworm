/**
 * The tests read English words, and the view starts in the language of the machine it runs on: Node says that of the
 * computer, so on an Italian one they would read Italian. Vitest runs this before each test file.
 */
Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true })
