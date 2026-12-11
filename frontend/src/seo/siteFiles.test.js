import { describe, expect, it } from 'vitest'
import business from '../config/business'
import { createJsonTranslator } from './routes'
import { buildLlmsTxt, buildRobotsTxt, buildSitemapXml } from './siteFiles'
import seoPlugin from './vitePlugin'

const SITE = 'https://example.th'
const posts = [{ slug: 'scaling', title: 'ขูดหินปูน', metaDescription: 'md & more', publishedAt: '2026-12-03' }]

describe('robots.txt', () => {
  it('allows crawling, blocks the staff app and the API, and names the sitemap', () => {
    expect(buildRobotsTxt(SITE)).toBe(
      ['User-agent: *', 'Allow: /', 'Disallow: /dashboard', 'Disallow: /api/', '', `Sitemap: ${SITE}/sitemap.xml`, ''].join('\n'),
    )
  })

  it('omits the sitemap line for noindex builds', () => {
    expect(buildRobotsTxt(SITE, { noindex: true })).not.toContain('Sitemap')
  })
})

describe('sitemap.xml', () => {
  const xml = buildSitemapXml(SITE, posts, { englishSlugs: ['scaling'] })
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  const entryFor = (loc) => xml.split('  <url>').find((entry) => entry.includes(`<loc>${loc}</loc>`))
  const alternatesOf = (loc) => [...entryFor(loc).matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]])

  it('lists every public route and article in Thai, then in English, with absolute urls', () => {
    const thai = ['/', '/about', '/services', '/contact', '/blog', '/booking', '/privacy', '/terms'].map((path) => `${SITE}${path}`)
    const english = ['/en', '/en/about', '/en/services', '/en/contact', '/en/blog', '/en/booking', '/en/privacy', '/en/terms'].map((path) => `${SITE}${path}`)
    expect(locs).toEqual([...thai.flatMap((loc, i) => [loc, english[i]]), `${SITE}/blog/scaling`, `${SITE}/en/blog/scaling`])
  })

  it('gives each language version xhtml:link alternates for both languages and x-default (Thai)', () => {
    const expected = [['th', `${SITE}/about`], ['en', `${SITE}/en/about`], ['x-default', `${SITE}/about`]]
    expect(alternatesOf(`${SITE}/about`)).toEqual(expected)
    expect(alternatesOf(`${SITE}/en/about`)).toEqual(expected)
    expect(alternatesOf(`${SITE}/en`)).toEqual([['th', `${SITE}/`], ['en', `${SITE}/en`], ['x-default', `${SITE}/`]])
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"')
  })

  it('lists an article without a translation in Thai only, with no alternates', () => {
    const untranslated = buildSitemapXml(SITE, [...posts, { slug: 'dentures', publishedAt: '2026-12-01' }], { englishSlugs: ['scaling'] })
    expect(untranslated).toContain(`<loc>${SITE}/blog/dentures</loc>`)
    expect(untranslated).not.toContain('/en/blog/dentures')
    const entry = untranslated.split('  <url>').find((part) => part.includes('/blog/dentures</loc>'))
    expect(entry).not.toContain('xhtml:link')
  })

  it('gives articles a lastmod and never lists private routes', () => {
    expect(xml).toContain('<lastmod>2026-12-03</lastmod>')
    expect(xml).not.toMatch(/dashboard|login|register|success|status/)
    expect(xml.startsWith('<?xml')).toBe(true)
  })
})

describe('llms.txt', () => {
  const translate = createJsonTranslator({ pageMeta: { home: { title: 'หน้าแรก', description: 'คำอธิบาย' }, about: { title: 'เกี่ยวกับ', description: 'x' }, privacy: { description: 'p' } }, privacy: { title: 'นโยบายความเป็นส่วนตัว' } })
  const text = buildLlmsTxt(SITE, { business, translate, posts })

  it('states the clinic facts from the business config', () => {
    expect(text).toContain(`# ${business.clinic.name}`)
    expect(text).toContain(business.clinic.phone)
    expect(text).toContain(business.clinic.addressThai)
    expect(text).toContain('10:00–20:00')
  })

  it('adds an English section that points at the /en pages and the translated articles', () => {
    const translateEn = createJsonTranslator({ pageMeta: { home: { title: 'Dentist in Klaeng', description: 'Home text' }, about: { title: 'About us', description: 'About text' }, privacy: { title: 'Privacy', description: 'p' } } })
    const withEnglish = buildLlmsTxt(SITE, { business, translate, posts, translateEn, postsEn: [{ slug: 'scaling', title: 'Dental Scaling', metaDescription: 'en md' }] })
    expect(withEnglish).toContain('## English')
    expect(withEnglish).toContain(`${SITE}/en`)
    expect(withEnglish).toContain(`- [Dentist in Klaeng](${SITE}/en): Home text`)
    expect(withEnglish).toContain(`- [About us](${SITE}/en/about): About text`)
    expect(withEnglish).toContain(`- [Dental Scaling](${SITE}/en/blog/scaling): en md`)
    expect(text).not.toContain('## English')
  })

  it('links the pages and articles', () => {
    expect(text).toContain(`- [ขูดหินปูน](${SITE}/blog/scaling): md & more`)
    expect(text).toContain(`(${SITE}/about)`)
    // A page without a custom title falls back to its legal-document title
    expect(text).toContain(`- [นโยบายความเป็นส่วนตัว](${SITE}/privacy): p`)
  })
})

describe('vite plugin', () => {
  const html = (env) => seoPlugin(env).transformIndexHtml.handler('<head>%SITE_URL%/x</head>')

  it('fills the site url and injects the site-wide JSON-LD', () => {
    const result = html({ VITE_SITE_URL: 'https://example.th/' })
    expect(result.html).toBe('<head>https://example.th/x</head>')
    const schemas = result.tags.filter((t) => t.tag === 'script').map((t) => JSON.parse(t.children))
    expect(schemas.map((s) => s['@type'])).toEqual(['Dentist', 'WebSite'])
    expect(result.tags.some((t) => t.tag === 'meta')).toBe(false)
  })

  it('adds a noindex robots meta for the demo build', () => {
    const { tags } = html({ VITE_NOINDEX: 'true' })
    expect(tags[0]).toMatchObject({ tag: 'meta', attrs: { name: 'robots', content: 'noindex' } })
  })
})
