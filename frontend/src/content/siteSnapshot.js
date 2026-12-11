/**
 * Build-time copy of the clinic's public doctors, promotional packages and testimonials, written by
 * scripts/fetchSiteSnapshot.mjs into siteSnapshot.generated.json (gitignored) on every `npm run build`.
 *
 * It is the first thing the home/about sections render (prerendered HTML and first client render) and what
 * they keep showing when the live request fails. The live API response replaces it and is authoritative.
 *
 * Only production builds use it: `npm run dev` and the tests start with an empty snapshot (and the file may
 * not exist at all), so they behave as before and never depend on a stale copy.
 */
const files = import.meta.glob('./siteSnapshot.generated.json', { eager: true, import: 'default' })

const EMPTY = Object.freeze({ dentists: [], promotions: [], testimonials: [] })

const listOf = (value) => (Array.isArray(value) ? value : [])
const normalize = (raw) => ({ dentists: listOf(raw?.dentists), promotions: listOf(raw?.promotions), testimonials: listOf(raw?.testimonials) })

let snapshot = import.meta.env.PROD ? normalize(Object.values(files)[0]) : EMPTY

export const getSiteSnapshot = () => snapshot

/** Tests only: replaces the snapshot (pass nothing to empty it). */
export const setSiteSnapshotForTests = (value) => {
  snapshot = value ? normalize(value) : EMPTY
}
