/**
 * Post-build check of the prerendered pages in dist/ (npm run check:prerender, run after npm run build).
 * Reads the built HTML as a crawler without JavaScript would and fails (exit 1) when a page lacks what the
 * prerender promises: language, title, one canonical, hreflang, one description, robots, JSON-LD and the
 * page's real text with plain <a href> links.
 *
 * Environment (same as the build): VITE_SITE_URL, VITE_BASE_PATH, VITE_NOINDEX.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPostTitle } from '../src/seo/blogSeo.js'
import { fileForUrl } from '../src/seo/prerenderHtml.js'
import { buildPageSeo, createJsonTranslator, getSitemapRoutes } from '../src/seo/routes.js'
import { NOINDEX_BUILD, SITE_URL } from '../src/seo/site.js'
import { localizePath } from '../src/seo/localePaths.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const readJson = (relative) => JSON.parse(readFileSync(join(root, relative), 'utf8'))
const base = process.env.VITE_BASE_PATH || '/paradise_31102026/'

const locales = { th: createJsonTranslator(readJson('src/locales/th.json')), en: createJsonTranslator(readJson('src/locales/en.json')) }
const posts = readJson('src/content/blog/postIndex.json')
const postsEn = readJson('src/content/blog/postIndex.en.json')

const failures = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
}

const decode = (text) =>
  text.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const visibleText = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
const all = (html, pattern) => [...html.matchAll(pattern)].map((match) => match[1] ?? match[0])
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`, 'i').exec(tag)?.[1]

const checkPage = ({ url, language, title, h1, bodyIncludes = [], jsonLdTypes = [], neutralPath }) => {
  const label = `${language.toUpperCase()} ${url}`
  const file = join(dist, fileForUrl(url))
  if (!existsSync(file)) return check(false, `${label}: ${fileForUrl(url)} was not written`)
  const html = readFileSync(file, 'utf8')
  const head = html.slice(0, html.indexOf('</head>'))
  const root = html.slice(html.indexOf('<div id="root"'))
  const pageUrl = `${SITE_URL}${url === '/' ? '/' : url}`

  check(new RegExp(`<html lang="${language}"`).test(html), `${label}: <html lang> is not ${language}`)
  check(decode(/<title>([\s\S]*?)<\/title>/.exec(head)?.[1] ?? '') === title, `${label}: <title> is not "${title}"`)
  check(all(head, /<title>/g).length === 1, `${label}: expected exactly one <title>`)
  check(all(head, /<meta name="description"[^>]*>/g).length === 1, `${label}: expected exactly one meta description`)
  check(all(head, /<meta name="description"[^>]*content="[^"]{20,}"/g).length === 1, `${label}: meta description is missing or too short`)
  check(root.includes('data-prerendered="'), `${label}: #root is not marked as prerendered`)

  const canonicals = all(head, /<link rel="canonical"[^>]*>/g)
  const alternates = all(head, /<link rel="alternate" hreflang="[^"]*"[^>]*>/g)
  if (NOINDEX_BUILD) {
    check(canonicals.length === 0 && alternates.length === 0, `${label}: a noindex build must not have canonical/hreflang`)
    check(/<meta name="robots" content="noindex"/.test(head), `${label}: noindex build without robots noindex`)
  } else {
    check(canonicals.length === 1 && attr(canonicals[0], 'href') === pageUrl, `${label}: canonical should be exactly one ${pageUrl} (got ${canonicals.map((c) => attr(c, 'href'))})`)
    const hreflangs = Object.fromEntries(alternates.map((tag) => [attr(tag, 'hreflang'), attr(tag, 'href')]))
    check(alternates.length === 3, `${label}: expected 3 hreflang links, got ${alternates.length}`)
    check(hreflangs.th === `${SITE_URL}${localizePath(neutralPath, 'th') === '/' ? '/' : localizePath(neutralPath, 'th')}`, `${label}: hreflang th wrong (${hreflangs.th})`)
    check(hreflangs.en === `${SITE_URL}${localizePath(neutralPath, 'en')}`, `${label}: hreflang en wrong (${hreflangs.en})`)
    check(hreflangs['x-default'] === hreflangs.th, `${label}: x-default should be the Thai URL`)
    check(!/<meta name="robots"[^>]*noindex/.test(head), `${label}: indexable page has robots noindex`)
    check(new RegExp(`<meta property="og:locale" content="${language === 'th' ? 'th_TH' : 'en_US'}"`).test(head), `${label}: og:locale wrong`)
    check(/<meta property="og:locale:alternate"/.test(head), `${label}: og:locale:alternate missing`)
  }

  const h1s = all(root, /<h1[^>]*>([\s\S]*?)<\/h1>/g).map((text) => visibleText(text).trim())
  check(h1s.length === 1 && (!h1 || h1s[0].includes(h1)), `${label}: expected one <h1>${h1 ? ` containing "${h1}"` : ''} (got ${JSON.stringify(h1s)})`)
  const text = visibleText(root)
  bodyIncludes.forEach((snippet) => check(text.includes(snippet), `${label}: page text lacks "${snippet.slice(0, 50)}"`))
  check(!/animate-pulse/.test(root), `${label}: loading state (skeleton/status) in static HTML`)
  check(/<a [^>]*href="[^"#]+"/.test(root), `${label}: no real <a href> links in the static HTML`)
  check(/<nav[\s\S]*?<a [^>]*href=/.test(root) && /<footer[\s\S]*?<a [^>]*href=/.test(root), `${label}: nav/footer links missing`)
  const hrefs = all(root, /<a [^>]*href="(\/[^"]*)"/g)
  const wrongLanguage = hrefs.filter((href) => (language === 'en' ? !/^\/en(\/|$)|^\/(login|register|dashboard|forgot-password)/.test(href.replace(base.replace(/\/$/, ''), '')) : /^\/en(\/|$)/.test(href)))
  // The language-toggle link is the one intended link into the other language
  check(wrongLanguage.every((href) => href.replace(base.replace(/\/$/, ''), '') === localizePath(neutralPath, language === 'en' ? 'th' : 'en')), `${label}: internal links outside the page's language: ${wrongLanguage}`)

  const types = all(html, /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g).map((json) => {
    try {
      return JSON.parse(json)['@type']
    } catch {
      return 'INVALID'
    }
  })
  check(!types.includes('INVALID'), `${label}: JSON-LD that does not parse`)
  ;['Dentist', 'WebSite', ...jsonLdTypes].forEach((type) => check(types.filter((found) => found === type).length === 1, `${label}: expected one ${type} JSON-LD (got ${types})`))
}

for (const language of ['th', 'en']) {
  for (const route of getSitemapRoutes()) {
    // privacy and terms define no custom title: "<page name> | <clinic>", as formatPageTitle does
    const seo = buildPageSeo(route.id, locales[language], { fallbackTitle: `${locales[language](`${route.id}.title`)} | Paradise Dental Clinic` })
    checkPage({ url: localizePath(route.path, language), language, title: seo.title, neutralPath: route.path })
  }
}

// Sample articles: heading, FAQ JSON-LD and body text from the post file itself
const articleSlugs = ['scaling', 'dental-implants']
for (const slug of articleSlugs) {
  for (const language of ['th', 'en']) {
    const post = readJson(`src/content/blog/posts${language === 'en' ? '-en' : ''}/${slug}.json`)
    const meta = { ...posts.find((entry) => entry.slug === slug), ...(language === 'en' ? postsEn.find((entry) => entry.slug === slug) : {}) }
    const headings = post.blocks.filter((block) => block.type === 'heading' && block.level === 2).map((block) => block.text)
    checkPage({
      url: localizePath(`/blog/${slug}`, language),
      language,
      neutralPath: `/blog/${slug}`,
      title: buildPostTitle(meta, language),
      h1: meta.title,
      bodyIncludes: [headings[0], headings[headings.length - 1]],
      jsonLdTypes: ['BlogPosting', 'BreadcrumbList', ...(post.blocks.some((block) => block.type === 'heading' && /คำถาม|faq|questions/i.test(block.text)) ? ['FAQPage'] : [])],
    })
  }
}
// Every article has a file in Thai; the English file exists exactly for translated articles
posts.forEach((post) => check(existsSync(join(dist, fileForUrl(`/blog/${post.slug}`))), `missing Thai article file for ${post.slug}`))
postsEn.forEach((post) => check(existsSync(join(dist, fileForUrl(`/en/blog/${post.slug}`))), `missing English article file for ${post.slug}`))

// Not-found page: only on builds served from a domain root (Apache sends it with status 404)
if (base === '/') {
  const notFound = existsSync(join(dist, '404.html')) ? readFileSync(join(dist, '404.html'), 'utf8') : ''
  check(/<meta name="robots" content="noindex, follow"/.test(notFound), '404.html: missing or without robots noindex')
  check(!/<link rel="canonical"/.test(notFound), '404.html: must not have a canonical')
} else {
  const shim = existsSync(join(dist, '404.html')) ? readFileSync(join(dist, '404.html'), 'utf8') : ''
  check(shim.includes('pathSegmentsToKeep'), '404.html: the GitHub Pages redirect shim must be kept for a project-site build')
}
check(!existsSync(join(dist, '.vite')) && !existsSync(join(root, 'dist-ssr')), 'build leftovers (dist/.vite or dist-ssr) were not cleaned up')

// Build-time snapshot sections (doctors, packages, reviews): reported, never a failure, because an empty
// snapshot is what the build produces when the API is unreachable
const snapshotFile = join(root, 'src/content/siteSnapshot.generated.json')
const snapshot = existsSync(snapshotFile) ? JSON.parse(readFileSync(snapshotFile, 'utf8')) : { dentists: [], promotions: [], testimonials: [] }
const snapshotCounts = ['dentists', 'promotions', 'testimonials'].map((key) => `${snapshot[key]?.length ?? 0} ${key}`).join(', ')
const pickText = (language) => ({
  doctors: snapshot.dentists?.map((dentist) => [dentist.firstName, dentist.lastName].filter(Boolean).join(' ')) ?? [],
  packages: snapshot.promotions?.map((item) => (language === 'th' ? item.titleTh : item.titleEn || item.titleTh)) ?? [],
  reviews: snapshot.testimonials?.map((item) => (language === 'th' ? item.quoteTh : item.quoteEn || item.quoteTh)) ?? [],
})
const snapshotReport = []
if (!snapshotCounts.match(/[1-9]/)) {
  snapshotReport.push('snapshot is EMPTY (API unreachable at build time?): home/about have no doctors, packages or reviews in the static HTML')
} else {
  const pages = [['/', 'th', ['doctors', 'packages', 'reviews']], ['/en', 'en', ['doctors', 'packages', 'reviews']], ['/about', 'th', ['doctors']], ['/en/about', 'en', ['doctors']]]
  for (const [url, language, kinds] of pages) {
    const file = join(dist, fileForUrl(url))
    const text = existsSync(file) ? visibleText(readFileSync(file, 'utf8')) : ''
    const wanted = pickText(language)
    const status = kinds.map((kind) => {
      const entries = wanted[kind]
      const found = entries.filter((entry) => text.includes(entry.trim().split('\n')[0])).length
      return `${kind} ${found}/${entries.length}`
    })
    snapshotReport.push(`${url}: ${status.join(', ')}`)
  }
}

if (failures.length) {
  console.error(`prerender check FAILED (${failures.length}):\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log(`site snapshot (${snapshotCounts}):\n  ${snapshotReport.join('\n  ')}`)
console.log(`prerender check passed (${NOINDEX_BUILD ? 'noindex demo build' : 'indexable build'}, base ${base}, site ${SITE_URL})`)
