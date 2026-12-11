import process from 'node:process'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import business from '../config/business'
import { buildPostSeo, buildPostTitle } from './blogSeo'

const SITE = 'https://example.th'
const meta = {
  slug: 'orthodontics', title: 'จัดฟัน', metaDescription: 'md', excerpt: 'ex', publishedAt: '2026-12-03', language: 'th',
  coverImage: { src: 'img/blog/orthodontics/cover.jpg', alt: 'a' },
}

describe('article seo', () => {
  it('generates the Thai and English document titles and honours seoTitle', () => {
    expect(buildPostTitle(meta, 'th')).toBe('จัดฟัน แกลง ระยอง | พาราไดซ์ เด็นทัล คลินิก')
    expect(buildPostTitle({ title: 'Braces' }, 'en')).toBe('Braces in Klaeng, Rayong | Paradise Dental Clinic')
    expect(buildPostTitle({ ...meta, seoTitle: 'Custom' }, 'th')).toBe('Custom')
  })

  it('builds head data with canonical path, absolute image and BlogPosting + BreadcrumbList', () => {
    const seo = buildPostSeo(business, SITE, meta, { blocks: [], homeLabel: 'หน้าแรก', blogLabel: 'บทความ' })
    expect(seo).toMatchObject({ path: '/blog/orthodontics', type: 'article', description: 'md', image: `${SITE}/img/blog/orthodontics/cover.jpg`, publishedTime: '2026-12-03' })
    expect(seo.jsonLd.map((s) => s['@type'])).toEqual(['BlogPosting', 'BreadcrumbList'])
    expect(seo.jsonLd[1].itemListElement.map((i) => i.name)).toEqual(['หน้าแรก', 'บทความ', 'จัดฟัน'])
  })

  it('adds FAQPage only for articles that really have FAQ pairs (real content)', () => {
    const dir = `${process.cwd()}/src/content/blog/posts/`
    const withFaq = []
    const withoutFaq = []
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const post = JSON.parse(readFileSync(`${dir}${file}`, 'utf8'))
      const seo = buildPostSeo(business, SITE, { ...post, slug: file.replace('.json', ''), language: 'th' }, { blocks: post.blocks, homeLabel: 'h', blogLabel: 'b' })
      ;(seo.jsonLd.some((s) => s['@type'] === 'FAQPage') ? withFaq : withoutFaq).push(post.title)
    }
    expect(withFaq.length).toBe(9)
    expect(withoutFaq).toHaveLength(3)
  })

  it('puts English article URLs under /en in the structured data and marks the language', () => {
    const seo = buildPostSeo(business, SITE, { ...meta, language: 'en', title: 'Braces' }, { blocks: [], homeLabel: 'Home', blogLabel: 'Articles', hasEnglish: true })
    // usePageMeta turns the neutral path + language into the canonical and hreflang links
    expect(seo).toMatchObject({ path: '/blog/orthodontics', language: 'en', alternates: true })
    const [posting, breadcrumb] = seo.jsonLd
    expect(posting).toMatchObject({ url: `${SITE}/en/blog/orthodontics`, inLanguage: 'en' })
    expect(breadcrumb.itemListElement.map((i) => i.item)).toEqual([`${SITE}/en`, `${SITE}/en/blog`, `${SITE}/en/blog/orthodontics`])
  })

  it('keeps Thai URLs for Thai articles and lists hreflang alternates only when a translation exists', () => {
    const translated = buildPostSeo(business, SITE, meta, { blocks: [], homeLabel: 'h', blogLabel: 'b', hasEnglish: true })
    expect(translated.alternates).toBe(true)
    expect(translated.jsonLd[0]).toMatchObject({ url: `${SITE}/blog/orthodontics`, inLanguage: 'th' })
    expect(translated.jsonLd[1].itemListElement[0].item).toBe(`${SITE}/`)

    const thaiOnly = buildPostSeo(business, SITE, meta, { blocks: [], homeLabel: 'h', blogLabel: 'b' })
    expect(thaiOnly.alternates).toBe(false)
  })
})
