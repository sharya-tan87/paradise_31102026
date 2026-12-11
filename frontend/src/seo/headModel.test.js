import { describe, expect, it } from 'vitest'
import { buildAlternates, buildHeadModel, pageUrl } from './headModel'

const SITE = 'https://example.th'
const base = { siteUrl: SITE, siteName: 'Clinic', title: 'T', description: 'D', path: '/about' }
const meta = (model, key) => model.meta.find((entry) => entry.key === key)?.content

describe('buildHeadModel', () => {
  it('gives each language a self-referencing canonical and the same three hreflang alternates', () => {
    const thai = buildHeadModel({ ...base, language: 'th' })
    const english = buildHeadModel({ ...base, language: 'en' })

    expect(thai.canonical).toBe(`${SITE}/about`)
    expect(english.canonical).toBe(`${SITE}/en/about`)
    const expected = [
      { hreflang: 'th', href: `${SITE}/about` },
      { hreflang: 'en', href: `${SITE}/en/about` },
      { hreflang: 'x-default', href: `${SITE}/about` },
    ]
    expect(thai.alternates).toEqual(expected)
    expect(english.alternates).toEqual(expected)
  })

  it('uses /en without a trailing slash for the English home page', () => {
    expect(buildHeadModel({ ...base, path: '/', language: 'en' }).canonical).toBe(`${SITE}/en`)
    expect(buildHeadModel({ ...base, path: '/', language: 'th' }).canonical).toBe(`${SITE}/`)
    expect(pageUrl(SITE, '/', 'en')).toBe(`${SITE}/en`)
  })

  it('sets og:locale, the alternate locale and og:url per language', () => {
    const english = buildHeadModel({ ...base, language: 'en-GB' })
    expect(meta(english, 'og:locale')).toBe('en_US')
    expect(meta(english, 'og:locale:alternate')).toBe('th_TH')
    expect(meta(english, 'og:url')).toBe(`${SITE}/en/about`)
    const thai = buildHeadModel({ ...base, language: 'th' })
    expect(meta(thai, 'og:locale')).toBe('th_TH')
    expect(meta(thai, 'og:locale:alternate')).toBe('en_US')
  })

  it('accepts a path that already carries the prefix', () => {
    expect(buildHeadModel({ ...base, path: '/en/about', language: 'th' }).canonical).toBe(`${SITE}/about`)
  })

  it('has neither canonical nor alternates for noindex pages and for the demo build', () => {
    const notFound = buildHeadModel({ ...base, language: 'th', robots: 'noindex, follow' })
    expect(notFound.canonical).toBeUndefined()
    expect(notFound.alternates).toEqual([])
    expect(meta(notFound, 'robots')).toBe('noindex, follow')

    const demo = buildHeadModel({ ...base, language: 'en', noindexBuild: true })
    expect(demo.canonical).toBeUndefined()
    expect(demo.alternates).toEqual([])
    expect(meta(demo, 'robots')).toBe('noindex')
  })

  it('leaves out the hreflang links of a page that exists in one language only, canonical to its own language', () => {
    const thaiOnlyArticle = buildHeadModel({ ...base, path: '/blog/dentures', language: 'th', alternates: false })
    expect(thaiOnlyArticle.alternates).toEqual([])
    expect(thaiOnlyArticle.canonical).toBe(`${SITE}/blog/dentures`)
    expect(meta(thaiOnlyArticle, 'og:locale:alternate')).toBeUndefined()
    // English URL showing the Thai article: the canonical is the Thai one
    expect(buildHeadModel({ ...base, path: '/blog/dentures', language: 'th', alternates: false }).canonical).toBe(`${SITE}/blog/dentures`)
  })

  it('has no canonical for states without a URL of their own', () => {
    const model = buildHeadModel({ ...base, path: null, language: 'th' })
    expect(model.canonical).toBeUndefined()
    expect(meta(model, 'og:url')).toBeUndefined()
  })

  it('carries title, description, article times and JSON-LD', () => {
    const model = buildHeadModel({ ...base, language: 'th', type: 'article', publishedTime: '2026-12-03', jsonLd: { '@type': 'BlogPosting' } })
    expect(model.title).toBe('T')
    expect(meta(model, 'description')).toBe('D')
    expect(meta(model, 'og:type')).toBe('article')
    expect(meta(model, 'article:published_time')).toBe('2026-12-03')
    expect(model.jsonLd).toEqual([{ '@type': 'BlogPosting' }])
  })
})

describe('buildAlternates', () => {
  it('lists Thai, English and x-default (Thai)', () => {
    expect(buildAlternates(SITE, '/blog').map((link) => link.hreflang)).toEqual(['th', 'en', 'x-default'])
  })
})
