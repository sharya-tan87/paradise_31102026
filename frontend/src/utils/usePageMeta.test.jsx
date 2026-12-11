import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import usePageMeta from './usePageMeta'

const Page = (props) => {
  usePageMeta(props)
  return null
}

const meta = (selector) => document.head.querySelector(selector)
const content = (selector) => meta(selector)?.getAttribute('content')

afterEach(async () => {
  document.head.innerHTML = ''
  document.title = ''
  await i18n.changeLanguage('th')
})

describe('usePageMeta', () => {
  it('sets title, description, Open Graph tags and JSON-LD, then restores the page on unmount', () => {
    document.head.innerHTML = '<meta name="description" content="old description">'
    document.title = 'Before'

    const { unmount } = render(
      <Page
        title="บทความ"
        description="new description"
        image="https://example.com/a.jpg"
        type="article"
        publishedTime="2026-12-03"
        jsonLd={{ '@type': 'BlogPosting', headline: '</script>' }}
      />
    )

    expect(document.title).toBe('บทความ')
    expect(content('meta[name="description"]')).toBe('new description')
    expect(content('meta[property="og:title"]')).toBe('บทความ')
    expect(content('meta[property="og:image"]')).toBe('https://example.com/a.jpg')
    expect(content('meta[property="og:type"]')).toBe('article')
    expect(content('meta[property="article:published_time"]')).toBe('2026-12-03')
    const script = meta('script[type="application/ld+json"]')
    expect(script.textContent).not.toContain('</script>')
    expect(JSON.parse(script.textContent).headline).toBe('</script>')

    unmount()

    expect(document.title).toBe('Before')
    expect(content('meta[name="description"]')).toBe('old description')
    expect(meta('meta[property="og:title"]')).toBeNull()
    expect(meta('meta[property="og:image"]')).toBeNull()
    expect(meta('script[type="application/ld+json"]')).toBeNull()
  })

  it('sets canonical, og:url, site name, locale and Twitter tags, with a default og:image', async () => {
    const { unmount } = render(<Page title="T" description="D" path="/blog" />)

    expect(meta('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/blog')
    expect(content('meta[property="og:url"]')).toBe('https://paradisedental.com/blog')
    expect(content('meta[property="og:site_name"]')).toBe('Paradise Dental Clinic')
    expect(content('meta[property="og:locale"]')).toBe('th_TH')
    expect(content('meta[property="og:type"]')).toBe('website')
    expect(content('meta[property="og:image"]')).toBe('https://paradisedental.com/img/og-default.png')
    expect(content('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(content('meta[name="twitter:title"]')).toBe('T')
    expect(content('meta[name="twitter:description"]')).toBe('D')
    expect(content('meta[name="twitter:image"]')).toBe('https://paradisedental.com/img/og-default.png')

    await act(async () => {
      await i18n.changeLanguage('en')
    })
    expect(content('meta[property="og:locale"]')).toBe('en_US')

    unmount()
    for (const selector of ['link[rel="canonical"]', 'meta[property="og:url"]', 'meta[name="twitter:card"]', 'meta[property="og:locale"]']) {
      expect(meta(selector), selector).toBeNull()
    }
  })

  it('uses the site root with a trailing slash as the home canonical and omits canonical without a path', () => {
    const { unmount } = render(<Page title="Home" path="/" />)
    expect(meta('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/')
    unmount()

    render(<Page title="No path" />)
    expect(meta('link[rel="canonical"]')).toBeNull()
    expect(meta('meta[property="og:url"]')).toBeNull()
  })

  it('sets robots and drops canonical for noindex pages, then restores the previous values', () => {
    document.head.innerHTML = '<meta name="robots" content="index, follow"><link rel="canonical" href="https://paradisedental.com/">'
    const { unmount } = render(<Page title="Login" path="/login" robots="noindex, nofollow" />)

    expect(content('meta[name="robots"]')).toBe('noindex, nofollow')
    // The page's own canonical is not added; the static one is left as it was found
    expect(meta('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/')

    unmount()
    expect(content('meta[name="robots"]')).toBe('index, follow')
  })

  it('does not leak canonical, robots or JSON-LD from one page to the next', () => {
    const first = render(<Page title="A" path="/a" jsonLd={{ '@type': 'FAQPage' }} />)
    expect(meta('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/a')
    first.unmount()

    const second = render(<Page title="B" robots="noindex, follow" />)
    expect(meta('link[rel="canonical"]')).toBeNull()
    expect(meta('script[type="application/ld+json"]')).toBeNull()
    expect(content('meta[name="robots"]')).toBe('noindex, follow')
    second.unmount()
    expect(meta('meta[name="robots"]')).toBeNull()
  })

  it('writes one script per JSON-LD entry and updates them when the data changes', () => {
    const { rerender } = render(<Page title="A" jsonLd={[{ '@type': 'BlogPosting' }, { '@type': 'BreadcrumbList' }]} />)
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(2)

    rerender(<Page title="A" jsonLd={[{ '@type': 'BlogPosting' }, { '@type': 'BreadcrumbList' }, { '@type': 'FAQPage' }]} />)
    const types = [...document.head.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)['@type'])
    expect(types).toEqual(['BlogPosting', 'BreadcrumbList', 'FAQPage'])
  })
})
