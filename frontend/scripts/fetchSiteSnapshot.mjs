/**
 * Build step (runs from "prebuild"): saves the clinic's public doctors, promotional packages and
 * testimonials into src/content/siteSnapshot.generated.json so the home and about pages can ship them in
 * the prerendered HTML and show them even when the API is unreachable for a visitor. The live API still
 * refreshes the data after the page loads (and is authoritative).
 *
 * Never fails the build: if the API is down, slow or returns an error, an empty snapshot is written and a
 * warning is printed. Only the fields the components render are kept (see the pick* functions).
 *
 * Environment: VITE_API_BASE_URL (same variable and default as src/services/api.js),
 * SITE_SNAPSHOT=off to skip the request, SITE_SNAPSHOT_TIMEOUT_MS (default 8000).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SNAPSHOT_FILE = resolve(root, 'src/content/siteSnapshot.generated.json')

const env = loadEnv('production', root)
const apiBase = (process.env.VITE_API_BASE_URL || env.VITE_API_BASE_URL || 'http://localhost:3001/api').replace(/\/+$/, '')
const timeoutMs = Number(process.env.SITE_SNAPSHOT_TIMEOUT_MS) || 8000

const keep = (source, fields) => Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]))
const bilingual = (names) => names.flatMap((name) => [`${name}Th`, `${name}En`])
const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [])

export const pickDentist = (item) => keep(item, ['id', 'firstName', 'lastName', 'role', 'specializations', 'bio', 'bioTh', 'imagePath'])
export const pickPromotion = (item) =>
  keep(item, ['id', 'icon', 'featured', 'priceAmount', ...bilingual(['badge', 'title', 'items', 'priceLabel', 'highlight', 'finePrint'])])
export const pickTestimonial = (item) => keep(item, ['id', 'rating', ...bilingual(['authorName', 'service', 'quote'])])

const getJson = async (path) => {
  const response = await fetch(`${apiBase}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response.json()
}

const empty = { dentists: [], promotions: [], testimonials: [] }

const fetchSnapshot = async () => {
  const [dentists, content] = await Promise.all([getJson('/dentist-profiles/public'), getJson('/site-content/public')])
  return {
    dentists: list(Array.isArray(dentists) ? dentists : dentists?.data).map(pickDentist),
    promotions: list(content?.promotions).map(pickPromotion),
    testimonials: list(content?.testimonials).map(pickTestimonial),
  }
}

let snapshot = empty
if (process.env.SITE_SNAPSHOT === 'off') {
  console.log('site snapshot: skipped (SITE_SNAPSHOT=off), writing an empty snapshot')
} else {
  try {
    snapshot = await fetchSnapshot()
    console.log(`site snapshot: ${snapshot.dentists.length} doctors, ${snapshot.promotions.length} packages, ${snapshot.testimonials.length} reviews from ${apiBase}`)
  } catch (error) {
    console.warn(`\nsite snapshot WARNING: could not read ${apiBase} (${error.cause?.code || error.message}).`)
    console.warn('  Writing an EMPTY snapshot: the prerendered pages will have no doctors, packages or reviews.')
    console.warn('  Visitors still get them from the live API after the page loads.\n')
  }
}

mkdirSync(dirname(SNAPSHOT_FILE), { recursive: true })
writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(snapshot, null, 2)}\n`)
