import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The GitHub Pages demo build: VITE_NOINDEX=true
vi.mock('../seo/site', async (importOriginal) => ({ ...(await importOriginal()), NOINDEX_BUILD: true, SITE_URL: 'https://owner.github.io/repo' }))

const { default: usePageMeta } = await import('./usePageMeta')

const Page = (props) => {
  usePageMeta(props)
  return null
}

afterEach(() => {
  document.head.innerHTML = ''
})

describe('usePageMeta on a noindex build', () => {
  it('keeps the static noindex and never makes a page indexable or canonical', () => {
    document.head.innerHTML = '<meta name="robots" content="noindex">'
    render(<Page title="Home" path="/" description="D" />)

    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.head.querySelector('meta[property="og:url"]')).toHaveAttribute('content', 'https://owner.github.io/repo/')
  })

  it('keeps a stricter robots value but forces noindex when the page asks for index', () => {
    const strict = render(<Page title="Login" robots="noindex, nofollow" />)
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
    strict.unmount()

    render(<Page title="Home" robots="index, follow" />)
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  })
})
