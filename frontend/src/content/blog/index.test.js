import { describe, expect, it } from 'vitest'
import { CATEGORIES, getAllPosts, getPostBySlug, getPostMeta, getRelatedPosts } from './index'

describe('blog content loader', () => {
  const posts = getAllPosts()

  it('exposes metadata only, newest first then by title', () => {
    for (const post of posts) expect(post).not.toHaveProperty('blocks')
    const sorted = [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title, 'th'))
    expect(posts.map((post) => post.slug)).toEqual(sorted.map((post) => post.slug))
  })

  it('only uses known categories', () => {
    for (const post of posts) expect(CATEGORIES).toContain(post.category)
  })

  it('looks up metadata synchronously and returns null for unknown slugs', async () => {
    expect(getPostMeta('does-not-exist')).toBeNull()
    expect(await getPostBySlug('does-not-exist')).toBeNull()
    expect(getPostMeta('../posts/scaling')).toBeNull()
  })

  it('loads the body of every listed article lazily', async () => {
    for (const { slug } of posts) {
      const post = await getPostBySlug(slug)
      expect(post.slug).toBe(slug)
      expect(Array.isArray(post.blocks)).toBe(true)
    }
  })

  it('returns related articles without the article itself, same category first', () => {
    for (const { slug, category } of posts) {
      const related = getRelatedPosts(slug, 3)
      expect(related.length).toBeLessThanOrEqual(3)
      expect(related.map((post) => post.slug)).not.toContain(slug)
      const sameCategory = posts.filter((post) => post.slug !== slug && post.category === category).length
      const leading = related.filter((post) => post.category === category).length
      expect(leading).toBe(Math.min(sameCategory, related.length))
      expect(related.slice(0, leading).every((post) => post.category === category)).toBe(true)
    }
  })
})
