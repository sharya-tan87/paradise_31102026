import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import i18n, { loadLocale } from './i18n'
import App from './App.jsx'
import { preloadRoute } from './routes/preload'
import { stripBase } from './seo/localePaths'

const root = document.getElementById('root')
const withoutTrailingSlash = (path) => path.replace(/\/+$/, '')

/**
 * The build writes real HTML for the public pages into #root and records its path in
 * data-prerendered (see scripts/prerender.mjs). It is hydrated only when it belongs to this URL:
 * the same path and no query string (the blog filter changes what is listed). Anything else
 * (app routes served from the SPA shell, ?category=...) is rendered from scratch, replacing it.
 */
const hasMatchingPrerender = () => {
  const path = root.getAttribute('data-prerendered')
  return Boolean(path) && path !== '*' && withoutTrailingSlash(path) === withoutTrailingSlash(window.location.pathname) && !window.location.search
}

const start = async () => {
  const hydrate = hasMatchingPrerender()

  // Strings for the page's language (the other language and the dashboard strings load on demand) and,
  // when hydrating, the route's lazy chunk, so the first render matches the HTML and shows no flash
  try {
    await Promise.all([
      loadLocale(i18n.language),
      hydrate ? preloadRoute(stripBase(window.location.pathname, import.meta.env.BASE_URL), i18n.language) : undefined,
    ])
  } catch {
    // Render anyway: a failed chunk surfaces as the page's own error state rather than a blank screen
  }

  const app = (
    <StrictMode>
      <App />
    </StrictMode>
  )
  if (hydrate) hydrateRoot(root, app)
  else createRoot(root).render(app)
}

start()
