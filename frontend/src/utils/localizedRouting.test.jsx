import { act, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import LanguageSync from '../components/LanguageSync'
import i18n, { enterThaiOnlyArea, leaveThaiOnlyArea } from '../i18n'
import { LocalizedLink, LocalizedNavLink, LocalizedNavigate } from './localizedRouting'
import { useLocalizedNavigate } from './useLocalizedPath'

const Where = () => <p data-testid="where">{useLocation().pathname}</p>

const Navigator = ({ to }) => {
  const navigate = useLocalizedNavigate()
  return <button type="button" onClick={() => navigate(to, { replace: true })}>go</button>
}

const renderAt = (path, ui) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LanguageSync />
      {ui}
      <Where />
    </MemoryRouter>,
  )

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('th'))
})

afterEach(async () => {
  leaveThaiOnlyArea()
  await act(() => i18n.changeLanguage('th'))
})

describe('localized links', () => {
  it('stay Thai in Thai and point under /en in English', async () => {
    const links = (
      <>
        <LocalizedLink to="/about">about</LocalizedLink>
        <LocalizedLink to="/">home</LocalizedLink>
        <LocalizedLink to="/blog/scaling">post</LocalizedLink>
        <LocalizedLink to="/booking/status?ref=REQ-1">status</LocalizedLink>
        <LocalizedNavLink to="/services">services</LocalizedNavLink>
        <LocalizedLink to={{ pathname: '/contact', search: '?a=1' }}>contact</LocalizedLink>
      </>
    )
    const thai = renderAt('/', links)
    expect(screen.getByText('about')).toHaveAttribute('href', '/about')
    expect(screen.getByText('home')).toHaveAttribute('href', '/')
    thai.unmount()

    renderAt('/en', links)
    expect(screen.getByText('about')).toHaveAttribute('href', '/en/about')
    expect(screen.getByText('home')).toHaveAttribute('href', '/en')
    expect(screen.getByText('post')).toHaveAttribute('href', '/en/blog/scaling')
    expect(screen.getByText('status')).toHaveAttribute('href', '/en/booking/status?ref=REQ-1')
    expect(screen.getByText('services')).toHaveAttribute('href', '/en/services')
    expect(screen.getByText('contact')).toHaveAttribute('href', '/en/contact?a=1')
  })

  it('leave app routes and external links as they are, whatever the language', () => {
    renderAt(
      '/en',
      <>
        <LocalizedLink to="/dashboard/staff">dash</LocalizedLink>
        <LocalizedLink to="/login">login</LocalizedLink>
        <LocalizedLink to="/forgot-password">forgot</LocalizedLink>
      </>,
    )
    expect(screen.getByText('dash')).toHaveAttribute('href', '/dashboard/staff')
    expect(screen.getByText('login')).toHaveAttribute('href', '/login')
    expect(screen.getByText('forgot')).toHaveAttribute('href', '/forgot-password')
  })

  it('navigate() and <Navigate> keep the current language', async () => {
    renderAt(
      '/en/booking',
      <Routes>
        <Route path="/en?/booking" element={<Navigator to="/booking/success" />} />
        <Route path="/en?/booking/success" element={<LocalizedNavigate to="/" replace />} />
        <Route path="*" element={null} />
      </Routes>,
    )
    expect(i18n.language).toBe('en')
    fireEvent.click(screen.getByText('go'))
    // /booking/success redirects home; both hops stay English
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/en$/)
  })
})

describe('LanguageSync (the URL is the source of truth on public pages)', () => {
  it('switches the interface to English for /en/... and persists it', async () => {
    renderAt('/en/about', null)
    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
  })

  it('shows a Thai URL in Thai even when English is stored (no redirect either)', async () => {
    localStorage.setItem('language', 'en')
    await act(() => i18n.changeLanguage('en'))
    renderAt('/about', null)
    expect(i18n.language).toBe('th')
    expect(localStorage.getItem('language')).toBe('th')
    expect(screen.getByTestId('where')).toHaveTextContent('/about')
  })

  it('does not decide the language on app routes', async () => {
    await act(() => i18n.changeLanguage('en'))
    renderAt('/login', null)
    expect(i18n.language).toBe('en')
  })

  it('follows the URL when the path changes', async () => {
    const view = renderAt(
      '/about',
      // What the language toggle renders: a plain router link to the other language's URL
      <Link to="/en/about">toggle</Link>,
    )
    expect(i18n.language).toBe('th')
    await act(async () => {
      fireEvent.click(screen.getByText('toggle'))
    })
    expect(i18n.language).toBe('en')
    expect(screen.getByTestId('where')).toHaveTextContent('/en/about')
    view.unmount()
  })

  it('lets a public URL replace the language remembered for the Thai-only dashboard', async () => {
    await act(() => i18n.changeLanguage('en'))
    enterThaiOnlyArea()
    expect(i18n.language).toBe('th')
    // Back on a public page: its URL says Thai, which wins over the remembered English
    renderAt('/about', null)
    leaveThaiOnlyArea()
    expect(i18n.language).toBe('th')
  })
})
