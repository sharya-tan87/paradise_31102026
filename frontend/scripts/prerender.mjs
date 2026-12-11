/**
 * Build-time prerender (runs after `vite build`, see the "build" script).
 *
 * 1. Builds src/entry-server.jsx with `vite build --ssr` (same plugins, pages imported statically).
 * 2. Renders every public page in Thai and English with the real React components (StaticRouter +
 *    renderToString, i18n loaded synchronously, article bodies loaded from the JSON files).
 * 3. Writes each page into the built index.html as <route>.html: about.html, en.html, blog/scaling.html,
 *    en/blog/scaling.html (index.html is the Thai home page). Real directories like about/ would make
 *    Apache 301 /about to /about/, hence flat files; see frontend/deploy/htaccess.example.
 *
 * No headless browser and no backend: API-driven sections (doctors) are left out of the static HTML and
 * the services/booking forms use their built-in fallback lists.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build, loadEnv } from 'vite'
import { buildPrerenderedHtml, fileForUrl } from '../src/seo/prerenderHtml.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist')
const ssrDir = join(root, 'dist-ssr')

const env = loadEnv('production', root)
const base = process.env.VITE_BASE_PATH || env.VITE_BASE_PATH || '/paradise_31102026/'
// A site served from a domain root owns its 404 page; a project site (GitHub Pages) keeps the redirect shim
const servesFromRoot = base === '/'

const manifestPath = join(distDir, '.vite', 'manifest.json')
if (!existsSync(join(distDir, 'index.html')) || !existsSync(manifestPath)) {
  throw new Error('prerender: run `vite build` first (dist/index.html and dist/.vite/manifest.json are missing)')
}

await build({
  root,
  logLevel: 'warn',
  build: { ssr: 'src/entry-server.jsx', outDir: ssrDir, emptyOutDir: true, manifest: false, copyPublicDir: false },
})

const entryFile = ['entry-server.js', 'entry-server.mjs'].map((name) => join(ssrDir, name)).find(existsSync)
if (!entryFile) throw new Error('prerender: server bundle not found in dist-ssr')
const server = await import(pathToFileURL(entryFile).href)

const template = readFileSync(join(distDir, 'index.html'), 'utf8')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

// --- modulepreload hints: the locale part, the page chunk and the article body this page needs ---
const chunks = Object.values(manifest)
const withImports = (chunk) => [chunk, ...(chunk.imports ?? []).map((key) => manifest[key])]
const chunkBySource = (predicate) => chunks.find((chunk) => predicate(chunk.src ?? chunk.name ?? ''))
const preloadsFor = ({ language, url }) => {
  const wanted = [chunkBySource((src) => src.includes(`virtual:locale/${language}/public`))]
  const page = (name) => chunkBySource((src) => src.endsWith(`pages/${name}.jsx`))
  const slug = /\/blog\/([^/]+)$/.exec(url)?.[1]
  if (slug) {
    wanted.push(page('BlogPostPage'), chunkBySource((src) => src.endsWith(`${language === 'en' ? 'posts-en' : 'posts'}/${slug}.json`)))
  } else if (/\/blog$/.test(url)) wanted.push(page('BlogIndexPage'))
  else if (/\/booking$/.test(url)) wanted.push(page('BookingPage'))
  else if (/\/privacy$/.test(url)) wanted.push(page('PrivacyPolicyPage'))
  else if (/\/terms$/.test(url)) wanted.push(page('TermsPage'))
  const files = new Set(wanted.filter(Boolean).flatMap(withImports).map((chunk) => chunk.file))
  const entry = chunks.find((chunk) => chunk.isEntry)
  // The entry and the CSS are already linked by the template
  files.delete(entry?.file)
  return [...files].filter((file) => file.endsWith('.js')).map((file) => `${base}${file}`)
}

const write = (relativeFile, content) => {
  const target = join(distDir, relativeFile)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

const routes = server.listRoutes()
const written = []
for (const route of routes) {
  const { html, head } = await server.renderRoute(route)
  const pathname = route.url === '/' ? base : `${base.replace(/\/+$/, '')}${route.url}`
  write(fileForUrl(route.url), buildPrerenderedHtml(template, { appHtml: html, language: route.language, head, rootPath: pathname, preloads: preloadsFor(route) }))
  written.push(fileForUrl(route.url))
}

// A URL that matches nothing: the (noindex) not-found page. Served by Apache with a 404 status.
if (servesFromRoot) {
  const { html, head } = await server.renderRoute({ language: 'th', url: '/page-not-found' })
  write('404.html', buildPrerenderedHtml(template, { appHtml: html, language: 'th', head, rootPath: '*' }))
  written.push('404.html')
}

rmSync(ssrDir, { recursive: true, force: true })
rmSync(join(distDir, '.vite'), { recursive: true, force: true })
console.log(`prerender: wrote ${written.length} pages${servesFromRoot ? ' (including 404.html)' : ' (404.html left as the GitHub Pages redirect shim)'}`)
