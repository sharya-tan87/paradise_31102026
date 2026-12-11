import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { registerFullLocales } from '../i18n.full'

// Vitest globals are off, so Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup()
})

// jsdom has no ResizeObserver, which Headless UI's anchored Menu and Combobox need.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// The app loads locale parts lazily; tests render screens directly, so register every string up front.
registerFullLocales()
