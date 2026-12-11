import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import seoPlugin from './src/seo/vitePlugin.js'
import localeSplitPlugin from './scripts/localeSplitPlugin.js'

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
export default defineConfig(({ mode, isSsrBuild }) => {
  const env = loadEnv(mode, process.cwd())

  return {
    // seoPlugin: site-wide JSON-LD, noindex for the demo build (VITE_NOINDEX), robots.txt, sitemap.xml, llms.txt
    // localeSplitPlugin: virtual:locale/<lang>/<part> chunks (see src/locales/namespaces.js)
    plugins: [react(), localeSplitPlugin(), seoPlugin(env)],
    base: resolveBasePath(env.VITE_BASE_PATH),
    resolve: {
      alias: {
        // The prerender (vite build --ssr, scripts/prerender.mjs) imports every page statically because
        // renderToString cannot wait for React.lazy; the browser build keeps the lazy pages.
        'app-pages': fileURLToPath(new URL(isSsrBuild ? './src/routes/pages.ssr.js' : './src/routes/pages.js', import.meta.url)),
      },
    },
    build: {
      // Lets the prerender add <link rel="modulepreload"> for each page's chunks (removed from dist afterwards)
      manifest: !isSsrBuild,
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
