import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import usePageMeta from './usePageMeta'

const Page = (props) => {
  usePageMeta(props)
  return null
}

const meta = (selector) => document.head.querySelector(selector)

afterEach(() => {
  document.head.innerHTML = ''
  document.title = ''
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
        jsonLd={{ '@type': 'Article', headline: '</script>' }}
      />
    )

    expect(document.title).toBe('บทความ')
    expect(meta('meta[name="description"]')).toHaveAttribute('content', 'new description')
    expect(meta('meta[property="og:title"]')).toHaveAttribute('content', 'บทความ')
    expect(meta('meta[property="og:image"]')).toHaveAttribute('content', 'https://example.com/a.jpg')
    expect(meta('meta[property="article:published_time"]')).toHaveAttribute('content', '2026-12-03')
    const script = meta('script[type="application/ld+json"]')
    expect(script.textContent).not.toContain('</script>')
    expect(JSON.parse(script.textContent).headline).toBe('</script>')

    unmount()

    expect(document.title).toBe('Before')
    expect(meta('meta[name="description"]')).toHaveAttribute('content', 'old description')
    expect(meta('meta[property="og:title"]')).toBeNull()
    expect(meta('script[type="application/ld+json"]')).toBeNull()
  })
})
