import { describe, expect, it } from 'vitest'
import business from '../config/business'
import {
  buildBlogPostingSchema, buildBreadcrumbSchema, buildDentistSchema, buildFaqSchema, buildSiteSchemas, buildWebSiteSchema, extractFaqPairs,
} from './jsonLd'

const SITE = 'https://example.th'

describe('Dentist / WebSite schema', () => {
  const dentist = buildDentistSchema(business, SITE)

  it('is sourced from the business config', () => {
    expect(dentist['@type']).toBe('Dentist')
    expect(dentist.name).toBe(business.clinic.name)
    expect(dentist.alternateName).toBe(business.clinic.nameThai)
    expect(dentist.telephone).toBe('+66886651546')
    expect(dentist.address).toMatchObject({ '@type': 'PostalAddress', postalCode: '21110', addressCountry: 'TH', addressRegion: 'Rayong' })
    expect(dentist.geo).toEqual({ '@type': 'GeoCoordinates', latitude: 12.775648, longitude: 101.64978 })
    expect(dentist.hasMap).toBe(business.clinic.mapUrl)
    expect(dentist.url).toBe(`${SITE}/`)
    expect(dentist.image).toBe(`${SITE}/img/og-default.png`)
    expect(dentist.logo).toBe(`${SITE}/img/paradise-logo.png`)
  })

  it('opens Tuesday to Sunday 10:00-20:00 and is closed Monday', () => {
    const [spec] = dentist.openingHoursSpecification
    expect(spec.dayOfWeek).toEqual(['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
    expect(spec).toMatchObject({ opens: '10:00', closes: '20:00' })
  })

  it('leaves out unconfirmed or unverifiable properties', () => {
    for (const key of ['sameAs', 'priceRange', 'aggregateRating', 'review']) expect(dentist).not.toHaveProperty(key)
  })

  it('builds a WebSite that points at the business and a site graph of both', () => {
    const site = buildWebSiteSchema(business, SITE)
    expect(site).toMatchObject({ '@type': 'WebSite', url: `${SITE}/`, publisher: { '@id': dentist['@id'] } })
    expect(buildSiteSchemas(business, SITE).map((s) => s['@type'])).toEqual(['Dentist', 'WebSite'])
  })
})

describe('BlogPosting and BreadcrumbList', () => {
  const post = buildBlogPostingSchema(business, SITE, {
    title: 'จัดฟัน', description: 'd', publishedAt: '2026-12-03', language: 'th', path: '/blog/orthodontics', imageUrl: `${SITE}/img/a.jpg`,
  })

  it('builds a BlogPosting with url, dates, language, publisher logo and the clinic as author', () => {
    expect(post['@type']).toBe('BlogPosting')
    expect(post.url).toBe(`${SITE}/blog/orthodontics`)
    expect(post.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': `${SITE}/blog/orthodontics` })
    expect(post.dateModified).toBe('2026-12-03')
    expect(post.inLanguage).toBe('th')
    expect(post.author).toMatchObject({ '@type': 'Organization', name: business.clinic.name })
    expect(post.publisher.logo).toEqual({ '@type': 'ImageObject', url: `${SITE}/img/paradise-logo.png` })
    expect(post.image).toEqual([`${SITE}/img/a.jpg`])
  })

  it('uses dateModified when given', () => {
    const modified = buildBlogPostingSchema(business, SITE, { title: 't', publishedAt: '2026-12-03', modifiedAt: '2027-01-02', language: 'en', path: '/blog/x' })
    expect(modified.dateModified).toBe('2027-01-02')
    expect(modified).not.toHaveProperty('image')
  })

  it('builds positions and absolute urls for the breadcrumb', () => {
    const crumbs = buildBreadcrumbSchema(SITE, [{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }, { name: 'X', path: '/blog/x' }])
    expect(crumbs.itemListElement.map((i) => [i.position, i.name, i.item])).toEqual([
      [1, 'Home', `${SITE}/`], [2, 'Blog', `${SITE}/blog`], [3, 'X', `${SITE}/blog/x`],
    ])
  })
})

describe('FAQPage', () => {
  const blocks = [
    { type: 'heading', level: 2, text: 'ขั้นตอน' },
    { type: 'heading', level: 3, text: 'ไม่ใช่คำถามของ FAQ' },
    { type: 'paragraph', content: ['ไม่ควรถูกนับ'] },
    { type: 'heading', level: 2, text: 'คำถามที่พบบ่อย' },
    { type: 'heading', level: 3, text: 'เจ็บไหม' },
    { type: 'paragraph', content: ['เจ็บ', { text: 'เล็กน้อย', bold: true }] },
    { type: 'paragraph', content: [{ text: 'ดูแล', href: '/blog/x' }, ' ให้ดี'] },
    { type: 'image', src: 'img/a.jpg', alt: 'a' },
    { type: 'heading', level: 3, text: 'กี่วันหาย' },
    { type: 'list', ordered: false, items: [['3 วัน'], ['ถึง 1 สัปดาห์']] },
    { type: 'heading', level: 3, text: 'ไม่มีคำตอบ' },
    { type: 'heading', level: 2, text: 'ราคา' },
    { type: 'heading', level: 3, text: 'หลัง FAQ' },
    { type: 'paragraph', content: ['ไม่ควรถูกนับ'] },
  ]

  it('pairs each H3 with its visible answer text inside the FAQ section only', () => {
    expect(extractFaqPairs(blocks)).toEqual([
      { question: 'เจ็บไหม', answer: 'เจ็บเล็กน้อย ดูแล ให้ดี' },
      { question: 'กี่วันหาย', answer: '3 วัน ถึง 1 สัปดาห์' },
    ])
  })

  it('builds a FAQPage, and returns null when there is no FAQ section or no pairs', () => {
    const schema = buildFaqSchema(blocks)
    expect(schema['@type']).toBe('FAQPage')
    expect(schema.mainEntity).toHaveLength(2)
    expect(schema.mainEntity[0]).toEqual({ '@type': 'Question', name: 'เจ็บไหม', acceptedAnswer: { '@type': 'Answer', text: 'เจ็บเล็กน้อย ดูแล ให้ดี' } })
    expect(buildFaqSchema([{ type: 'heading', level: 2, text: 'ขั้นตอน' }])).toBeNull()
    expect(buildFaqSchema([{ type: 'heading', level: 2, text: 'FAQ' }])).toBeNull()
    expect(buildFaqSchema(undefined)).toBeNull()
  })
})
