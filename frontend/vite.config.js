import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Public path the app is served from. GitHub Pages serves it under the
// repository name; Hostinger serves it from the domain root (VITE_BASE_PATH=/).
const DEFAULT_BASE_PATH = '/paradise_31102026/'

const VENDOR_REACT = /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/

function resolveBasePath(value) {
  const base = value || DEFAULT_BASE_PATH
  if (!base.startsWith('/') || !base.endsWith('/')) {
    throw new Error(`VITE_BASE_PATH must start and end with "/" (got "${base}")`)
  }
  return base
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())

  return {
    plugins: [react()],
    base: resolveBasePath(env.VITE_BASE_PATH),
    build: {
      rollupOptions: {
        output: {
          // React and the router change far less often than the app code, so
          // they get their own long-cacheable chunk. Everything else is split
          // by Rollup along the lazy route boundaries in App.jsx.
          manualChunks(id) {
            if (VENDOR_REACT.test(id)) return 'vendor-react'
            return undefined
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      include: ['src/**/*.test.{js,jsx}'],
      css: false,
      // Full-page render tests can exceed the 5s default on a busy machine: the first test
      // in a file also pays for compiling the page, which took 20-40s on a heavily loaded host.
      testTimeout: 60000,
      hookTimeout: 60000,
      // Run in the clinic's timezone (UTC+7) so local-vs-UTC date bugs show up
      // no matter where the tests run.
      env: { TZ: 'Asia/Bangkok' },
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{js,jsx}'],
        exclude: ['src/**/*.test.{js,jsx}', 'src/test/**', 'src/main.jsx'],
        reporter: ['text-summary', 'lcov'],
      },
    },
  }
})
