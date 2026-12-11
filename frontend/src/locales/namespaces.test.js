import { describe, expect, it } from 'vitest'
import en from './en.json'
import th from './th.json'
import { DASHBOARD_KEYS, splitLocale } from './namespaces'

// Source of every non-test module under src, by path relative to this folder ("../pages/HomePage.jsx")
const sources = import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.{js,jsx}', '!../test/**'], { query: '?raw', import: 'default', eager: true })

const dirname = (path) => path.slice(0, path.lastIndexOf('/'))
const normalize = (path) => {
  const parts = []
  path.split('/').forEach((part) => {
    if (part === '..') parts.pop()
    else if (part !== '.' && part !== '') parts.push(part)
  })
  return `/${parts.join('/')}`
}
const resolveImport = (from, specifier) => {
  if (!specifier.startsWith('.')) return null
  const base = normalize(`${dirname(from)}/${specifier}`)
  return ['', '.js', '.jsx', '/index.js', '/index.jsx'].map((suffix) => `${base}${suffix}`).find((candidate) => candidate in normalized) ?? null
}
// Keys of `sources` rewritten to absolute-looking paths so resolveImport can compare them
const normalized = Object.fromEntries(Object.entries(sources).map(([path, code]) => [normalize(`/locales/${path}`), code]))

// Everything the browser bundle's entry and the public pages import statically (dynamic import() is a lazy chunk, so it is not followed)
const PUBLIC_ROOTS = [
  'main.jsx', 'App.jsx', 'routes/AppRoutes.jsx', 'routes/pages.js', 'routes/preload.js',
  'pages/BlogIndexPage.jsx', 'pages/BlogPostPage.jsx', 'pages/BookingPage.jsx', 'pages/BookingSuccessPage.jsx', 'pages/BookingStatusPage.jsx',
  'pages/LoginPage.jsx', 'pages/RegisterPage.jsx', 'pages/ForgotPasswordPage.jsx', 'pages/ResetPasswordPage.jsx', 'pages/UnauthorizedPage.jsx',
  'pages/PrivacyPolicyPage.jsx', 'pages/TermsPage.jsx',
].map((path) => normalize(`/${path}`))

const publicModules = () => {
  const seen = new Set()
  const walk = (path) => {
    if (seen.has(path) || !(path in normalized)) return
    seen.add(path)
    for (const match of normalized[path].matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) {
      const target = resolveImport(path, match[1] ?? match[2])
      if (target) walk(target)
    }
  }
  PUBLIC_ROOTS.forEach(walk)
  return [...seen]
}

describe('locale parts', () => {
  it('splits by top-level key without losing or duplicating anything', () => {
    ;[th, en].forEach((messages) => {
      const { public: publicPart, dashboard } = splitLocale(messages)
      expect(Object.keys(publicPart).filter((key) => key in dashboard)).toEqual([])
      expect({ ...publicPart, ...dashboard }).toEqual(messages)
      expect(Object.keys(dashboard).sort()).toEqual([...DASHBOARD_KEYS].sort())
    })
  })

  it('lists only keys that exist in both languages', () => {
    DASHBOARD_KEYS.forEach((key) => {
      expect(th, key).toHaveProperty(key)
      expect(en, key).toHaveProperty(key)
    })
  })

  it('keeps every dashboard-only key out of the code public visitors download', () => {
    const modules = publicModules()
    expect(modules.length).toBeGreaterThan(40)
    // Sanity: the walk does not reach the lazy dashboard pages
    expect(modules.some((path) => path.endsWith('/pages/BillingPage.jsx'))).toBe(false)
    expect(modules.some((path) => path.endsWith('/pages/HomePage.jsx'))).toBe(true)

    const offenders = []
    for (const key of DASHBOARD_KEYS) {
      const usage = new RegExp(`['"\`]${key}(['"\`.])`)
      modules.filter((path) => usage.test(normalized[path])).forEach((path) => offenders.push(`${key} <- ${path}`))
    }
    // A hit means public code needs this key: remove it from DASHBOARD_KEYS (src/locales/namespaces.js)
    expect(offenders).toEqual([])
  })
})
