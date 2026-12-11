import { describe, expect, it } from 'vitest'
import { DEFAULT_SITE_URL, absoluteUrl, isNoindexBuild, normalizeSiteUrl } from './site'

describe('site url', () => {
  it('falls back to the default for a blank value and strips trailing slashes', () => {
    expect(normalizeSiteUrl(undefined)).toBe(DEFAULT_SITE_URL)
    expect(normalizeSiteUrl('  ')).toBe(DEFAULT_SITE_URL)
    expect(normalizeSiteUrl('https://example.th/')).toBe('https://example.th')
    expect(DEFAULT_SITE_URL).toMatch(/^https:\/\/[^/]+$/)
  })

  it('accepts a path prefix (GitHub Pages) and rejects malformed values', () => {
    expect(normalizeSiteUrl('https://owner.github.io/repo/')).toBe('https://owner.github.io/repo')
    expect(() => normalizeSiteUrl('paradisedental.com')).toThrow(/VITE_SITE_URL/)
    expect(() => normalizeSiteUrl('https://a.com/?x=1')).toThrow(/VITE_SITE_URL/)
  })

  it('builds absolute urls from a path with or without a leading slash', () => {
    expect(absoluteUrl('/about', 'https://x.th')).toBe('https://x.th/about')
    expect(absoluteUrl('img/a.png', 'https://x.th')).toBe('https://x.th/img/a.png')
  })

  it('reads the noindex flag', () => {
    expect(isNoindexBuild('true')).toBe(true)
    expect(isNoindexBuild('TRUE')).toBe(true)
    expect(isNoindexBuild('false')).toBe(false)
    expect(isNoindexBuild(undefined)).toBe(false)
  })
})
