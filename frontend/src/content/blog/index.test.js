import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  createBlogContent,
  getAllPosts,
  getPostBySlug,
  getPostMeta,
  getRelatedPosts,
  normalizeLanguage,
} from './index'

const sortedSlugs = (list, language) =>
  [...list]
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title, language))
    .map((post) => post.slug)

describe('blog content loader (real articles)', () => {
  const posts = getAllPosts()

  it('exposes metadata only, newest first then by title', () => {
    for (const post of posts) expect(post).not.toHaveProperty('blocks')
    expect(posts.map((post) => post.slug)).toEqual(sortedSlugs(posts, 'th'))
  })

  it('defaults to Thai', () => {
    expect(getAllPosts('th')).toBe(posts)
    for (const post of posts) expect(post.language).toBe('th')
  })

  it('only uses known categories', () => {
    for (const post of posts) expect(CATEGORIES).toContain(post.category)
  })

  it('looks up metadata synchronously and returns null for unknown slugs', async () => {
    expect(getPostMeta('does-not-exist')).toBeNull()
    expect(getPostMeta('does-not-exist', 'en')).toBeNull()
    expect(await getPostBySlug('does-not-exist')).toBeNull()
    expect(await getPostBySlug('does-not-exist', 'en')).toBeNull()
    expect(getPostMeta('../posts/scaling')).toBeNull()
    expect(getPostMeta('../posts-en/scaling', 'en')).toBeNull()
  })

  it('loads the body of every listed article lazily', async () => {
    for (const { slug } of posts) {
      const post = await getPostBySlug(slug)
      expect(post.slug).toBe(slug)
      expect(post.language).toBe('th')
      expect(Array.isArray(post.blocks)).toBe(true)
    }
  })

  // Translations are added over time, so this holds for any mix of translated and Thai-only articles
  it('lists the same articles in English, translated where possible and Thai otherwise', async () => {
    const english = getAllPosts('en')
    expect(english.map((post) => post.slug).sort()).toEqual(posts.map((post) => post.slug).sort())
    expect(english.map((post) => post.slug)).toEqual(sortedSlugs(english, 'en'))

    for (const meta of english) {
      const thai = getPostMeta(meta.slug, 'th')
      expect(meta).not.toHaveProperty('blocks')
      expect(['th', 'en']).toContain(meta.language)
      expect({ category: meta.category, publishedAt: meta.publishedAt }).toEqual({ category: thai.category, publishedAt: thai.publishedAt })
      if (meta.language === 'th') expect(meta).toBe(thai)

      const post = await getPostBySlug(meta.slug, 'en')
      expect(post.language).toBe(meta.language)
      expect(post.title).toBe(meta.title)
      expect(Array.isArray(post.blocks)).toBe(true)
    }
  })

  it('returns related articles without the article itself, same category first', () => {
    for (const language of ['th', 'en']) {
      const list = getAllPosts(language)
      for (const { slug, category } of list) {
        const related = getRelatedPosts(slug, 3, language)
        expect(related.length).toBeLessThanOrEqual(3)
        expect(related.map((post) => post.slug)).not.toContain(slug)
        for (const post of related) expect(post).toBe(getPostMeta(post.slug, language))
        const sameCategory = list.filter((post) => post.slug !== slug && post.category === category).length
        const leading = related.filter((post) => post.category === category).length
        expect(leading).toBe(Math.min(sameCategory, related.length))
        expect(related.slice(0, leading).every((post) => post.category === category)).toBe(true)
      }
    }
  })
})

describe('normalizeLanguage', () => {
  it('maps any English locale to en and everything else to th', () => {
    expect(normalizeLanguage('en')).toBe('en')
    expect(normalizeLanguage('en-GB')).toBe('en')
    expect(normalizeLanguage('th')).toBe('th')
    expect(normalizeLanguage('fr')).toBe('th')
    expect(normalizeLanguage(undefined)).toBe('th')
  })
})

describe('createBlogContent (language selection and Thai fallback)', () => {
  const meta = (slug, title, extra = {}) => ({
    slug,
    title,
    excerpt: `${title} excerpt`,
    metaDescription: `${title} description`,
    category: 'preventive',
    publishedAt: '2026-12-03',
    coverImage: { src: `img/blog/${slug}/cover.jpg`, alt: `ภาพ ${title}` },
    ...extra,
  })
  const body = (title) => async () => ({ title, blocks: [{ type: 'paragraph', content: [title] }] })

  const content = createBlogContent({
    index: [
      meta('scaling', 'การขูดหินปูน'),
      meta('veneers', 'วีเนียร์', { category: 'cosmetic' }),
      meta('dentures', 'ฟันปลอม', { category: 'restorative' }),
      meta('orphan-index', 'ไม่มีไฟล์'),
    ],
    enIndex: [
      // Translated fields only; category and date must come from the Thai entry
      { slug: 'scaling', title: 'Dental Scaling', excerpt: 'Scaling excerpt', metaDescription: 'Scaling description', coverImage: { src: 'img/blog/scaling/cover.jpg', alt: 'Scaler removing tartar' } },
      // English index entry without an English body: must fall back to Thai
      { slug: 'dentures', title: 'Dentures', excerpt: 'x', metaDescription: 'x', coverImage: null },
      // English entry for an article that has no Thai master: ignored
      { slug: 'english-only', title: 'English only', excerpt: 'x', metaDescription: 'x', coverImage: null },
    ],
    loaders: {
      './posts/scaling.json': body('การขูดหินปูน'),
      './posts/veneers.json': body('วีเนียร์'),
      './posts/dentures.json': body('ฟันปลอม'),
    },
    enLoaders: {
      './posts-en/scaling.json': body('Dental Scaling'),
      // English body without an index entry (stale index): not used either
      './posts-en/veneers.json': body('Veneers'),
      './posts-en/english-only.json': body('English only'),
    },
  })

  it('keeps Thai as the default list, ignoring index entries without a file', () => {
    expect(content.getAllPosts().map((post) => post.slug)).toEqual(['scaling', 'dentures', 'veneers'])
    expect(content.getAllPosts('th').every((post) => post.language === 'th')).toBe(true)
  })

  it('uses the English metadata when the article is translated', () => {
    const scaling = content.getPostMeta('scaling', 'en')
    expect(scaling).toMatchObject({
      title: 'Dental Scaling',
      excerpt: 'Scaling excerpt',
      metaDescription: 'Scaling description',
      category: 'preventive',
      publishedAt: '2026-12-03',
      coverImage: { alt: 'Scaler removing tartar' },
      language: 'en',
    })
  })

  it('falls back to Thai, marked as such, when either English file is missing', () => {
    expect(content.getPostMeta('dentures', 'en')).toMatchObject({ title: 'ฟันปลอม', language: 'th' })
    expect(content.getPostMeta('veneers', 'en')).toMatchObject({ title: 'วีเนียร์', language: 'th' })
    expect(content.getPostMeta('english-only', 'en')).toBeNull()
  })

  it('sorts each language with its own collation', () => {
    expect(content.getAllPosts('en').map((post) => post.title)).toEqual(['Dental Scaling', 'วีเนียร์', 'ฟันปลอม'].sort((a, b) => a.localeCompare(b, 'en')))
    expect(content.getAllPosts('en-GB')).toBe(content.getAllPosts('en'))
  })

  it('loads the English body when translated and the Thai body otherwise', async () => {
    expect(await content.getPostBySlug('scaling', 'en')).toMatchObject({ slug: 'scaling', title: 'Dental Scaling', language: 'en' })
    expect(await content.getPostBySlug('scaling', 'th')).toMatchObject({ title: 'การขูดหินปูน', language: 'th' })
    expect(await content.getPostBySlug('veneers', 'en')).toMatchObject({ title: 'วีเนียร์', language: 'th' })
    expect(await content.getPostBySlug('dentures', 'en')).toMatchObject({ title: 'ฟันปลอม', language: 'th' })
    expect(await content.getPostBySlug('english-only', 'en')).toBeNull()
  })

  it('returns related articles in the requested language', () => {
    expect(content.getRelatedPosts('veneers', 3, 'en').map((post) => [post.slug, post.language])).toEqual(
      content.getAllPosts('en').filter((post) => post.slug !== 'veneers').map((post) => [post.slug, post.language])
    )
    expect(content.getRelatedPosts('veneers', 3, 'en').find((post) => post.slug === 'scaling').title).toBe('Dental Scaling')
  })

  it('rejects when a body chunk cannot be fetched, so the page can offer a retry', async () => {
    const failing = createBlogContent({
      index: [meta('scaling', 'การขูดหินปูน')],
      enIndex: [{ slug: 'scaling', title: 'Dental Scaling', excerpt: 'x', metaDescription: 'x', coverImage: null }],
      loaders: { './posts/scaling.json': body('การขูดหินปูน') },
      enLoaders: { './posts-en/scaling.json': () => Promise.reject(new Error('offline')) },
    })
    await expect(failing.getPostBySlug('scaling', 'en')).rejects.toThrow('offline')
  })
})
