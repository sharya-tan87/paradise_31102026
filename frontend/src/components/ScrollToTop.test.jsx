import { act, render, screen, waitFor } from '@testing-library/react'
import { useEffect, useRef, useState } from 'react'
import { MemoryRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ScrollToTop from './ScrollToTop'

// Hands the router's navigate function to the test once mounted.
const router = { navigate: null }
const NavigateProbe = () => {
  const navigate = useNavigate()
  useEffect(() => {
    router.navigate = navigate
  }, [navigate])
  return null
}

// Renders its heading only after mount, like a lazy route that resolves late.
const LateArticle = () => {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 20)
    return () => clearTimeout(timer)
  }, [])
  return ready ? <h2 id="section-4">late heading</h2> : <p>loading article</p>
}

// A page whose heading renders after mount, like a lazy route.
const LatePage = () => {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 20)
    return () => clearTimeout(timer)
  }, [])
  return <main>{ready ? <h1>Late page</h1> : <p>loading page</p>}</main>
}

// A page that places focus itself on mount.
const AutofocusPage = () => {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.focus()
  }, [])
  return <main><h1>Search</h1><input ref={ref} aria-label="search box" /></main>
}

const renderAt = (entry = '/') => render(
  <MemoryRouter initialEntries={[entry]}>
    <ScrollToTop />
    <NavigateProbe />
    <Routes>
      <Route path="/" element="home" />
      <Route path="/booking" element="booking form" />
      <Route path="/booking/success" element="booking success" />
      <Route path="/old" element={<Navigate to="/about" replace />} />
      <Route path="/about" element="about" />
      <Route path="/en/about" element={<main><h1>About (English)</h1></main>} />
      <Route path="/en" element="home (English)" />
      {/* One route for both languages, as in AppRoutes, so the page stays mounted across a language switch */}
      <Route path="/en?/article" element={<main><h1>Article</h1><a href="/en/article">language toggle</a></main>} />
      <Route path="/blog" element="blog index" />
      <Route
        path="/blog/post"
        element={<article><h2 id="section-2">second heading</h2><h2 id="section-5">fifth heading</h2></article>}
      />
      <Route path="/blog/late" element={<LateArticle />} />
      <Route path="/page-a" element={<main><h1>Page A</h1><a href="#x">link in A</a></main>} />
      <Route path="/page-b" element={<main><h1>Page B</h1></main>} />
      <Route path="/page-late" element={<LatePage />} />
      <Route path="/page-autofocus" element={<AutofocusPage />} />
    </Routes>
  </MemoryRouter>,
)

const go = (to) => act(() => { router.navigate(to) })

describe('ScrollToTop', () => {
  let scrollTo
  let scrollIntoView
  const originalScrollIntoView = Element.prototype.scrollIntoView

  beforeEach(() => {
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
  })

  afterEach(() => {
    scrollTo.mockRestore()
    Element.prototype.scrollIntoView = originalScrollIntoView
  })

  it('does not move the page on first load without a hash', () => {
    renderAt('/booking')
    expect(scrollTo).not.toHaveBeenCalled()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('scrolls to the top when a link changes the pathname', () => {
    renderAt('/booking')
    go('/booking/success')
    expect(screen.getByText('booking success')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('scrolls to the top after a replace redirect', () => {
    renderAt('/')
    go('/old')
    expect(screen.getByText('about')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('leaves the scroll alone when only the query string changes', () => {
    renderAt('/blog')
    go('/blog?category=preventive')
    go('/blog?category=cosmetic')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('leaves the scroll to the browser on back/forward', () => {
    renderAt('/booking')
    go('/booking/success')
    scrollTo.mockClear()
    go(-1)
    expect(screen.getByText('booking form')).toBeInTheDocument()
    go(1)
    expect(screen.getByText('booking success')).toBeInTheDocument()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('scrolls to the hash target instead of the top on a new page', () => {
    renderAt('/blog')
    go('/blog/post#section-5')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByText('fifth heading'))
  })

  it('scrolls to a new hash on the same page without jumping to the top', () => {
    renderAt('/blog/post')
    go('#section-2')
    expect(scrollTo).not.toHaveBeenCalled()
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByText('second heading'))
  })

  it('waits for a hash target that renders after the navigation', async () => {
    renderAt('/')
    go('/blog/late#section-4')
    expect(scrollIntoView).not.toHaveBeenCalled()
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByText('late heading'))
  })

  it('moves focus to the new page heading after a pathname change', () => {
    renderAt('/page-a')
    // First load leaves focus alone
    expect(document.activeElement).toBe(document.body)
    go('/page-b')
    const heading = screen.getByRole('heading', { level: 1, name: 'Page B' })
    expect(document.activeElement).toBe(heading)
    expect(heading).toHaveAttribute('tabindex', '-1')
  })

  it('does not move focus when only the query string changes', () => {
    renderAt('/page-a')
    const link = screen.getByText('link in A')
    link.focus()
    go('/page-a?tab=2')
    expect(document.activeElement).toBe(link)
  })

  it('waits for a heading that renders after the navigation', async () => {
    renderAt('/page-a')
    go('/page-late')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Late page' })))
  })

  it('leaves focus where the new page put it', () => {
    renderAt('/page-a')
    go('/page-autofocus')
    expect(document.activeElement).toBe(screen.getByLabelText('search box'))
  })

  it('keeps the scroll and focus when only the language prefix changes', () => {
    renderAt('/article')
    const toggle = screen.getByText('language toggle')
    toggle.focus()
    go('/en/article')
    go('/article')
    go('/en/article')
    expect(scrollTo).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(toggle)
  })

  it('treats the English home page as the same page as the Thai one', () => {
    renderAt('/')
    go('/en')
    expect(screen.getByText('home (English)')).toBeInTheDocument()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('still scrolls to the top when the page changes along with the language', () => {
    renderAt('/booking')
    go('/en/about')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'About (English)' }))
  })

  it('scrolls to the hash target on first load of a URL with a hash', async () => {
    renderAt('/blog/late#section-4')
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByText('late heading'))
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
