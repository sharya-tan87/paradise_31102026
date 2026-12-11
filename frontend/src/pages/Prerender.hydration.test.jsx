import { act } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { MemoryRouter, StaticRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { setSiteSnapshotForTests } from '../content/siteSnapshot'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import BookingPage from './BookingPage'
import HomePage from './HomePage'
import ServicesPage from './ServicesPage'

// The API never answers: the prerendered HTML and the first hydrated render must not depend on it
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicServices: vi.fn(() => new Promise(() => {})),
  getPublicDentists: vi.fn(() => new Promise(() => {})),
  getPublicSiteContent: vi.fn(() => new Promise(() => {})),
}))

// The build renders with StaticRouter; the browser hydrates under its own router
const ui = (Page, path, Router = MemoryRouter) => (
  <Router {...(Router === StaticRouter ? { location: path } : { initialEntries: [path] })}>
    <Page />
  </Router>
)

// Renders on the "server" (renderToString), puts the HTML in the page and hydrates it like main.jsx does
const hydrate = async (Page, path) => {
  const html = renderToString(ui(Page, path, StaticRouter))
  const container = document.createElement('div')
  container.innerHTML = html
  document.body.appendChild(container)
  let root
  await act(async () => {
    root = hydrateRoot(container, ui(Page, path))
  })
  return { html, container, root }
}

let errors
// react-hook-form's useForm calls useLayoutEffect, which React 18 warns about in renderToString (harmless: nothing to run on the server)
const unexpectedErrors = () => errors.mock.calls.filter(([message]) => !String(message).includes('useLayoutEffect does nothing on the server'))
beforeEach(async () => {
  resetBookableServicesCache()
  await i18n.changeLanguage('th')
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  setSiteSnapshotForTests()
  errors.mockRestore()
  document.body.innerHTML = ''
})

describe('prerendered pages hydrate without mismatches', () => {
  it('home: no doctors section in the static HTML, the section appears after hydration', async () => {
    const { html, container } = await hydrate(HomePage, '/')
    expect(unexpectedErrors()).toEqual([])
    expect(html).not.toContain('aria-busy')
    expect(html).toContain('<h1')
    // After hydration the team section starts loading from the API (skeleton), as in a client-only render
    expect(container.querySelector('section[aria-busy="true"]')).not.toBeNull()
  })

  it('home: clinic-managed packages and reviews are not in the static HTML; their skeletons appear after hydration', async () => {
    const { html, container } = await hydrate(HomePage, '/')
    expect(unexpectedErrors()).toEqual([])
    expect(html).not.toContain('pricing-heading')
    expect(html).not.toContain('reviews-heading')
    expect(html).not.toContain(i18n.t('pricing.title'))
    expect(html).not.toContain(i18n.t('reviews.title'))
    ;['pricing-heading', 'reviews-heading'].forEach((id) => {
      expect(container.querySelector(`section[aria-labelledby="${id}"][aria-busy="true"]`)).not.toBeNull()
    })
  })

  it('home with a build-time snapshot: doctors, packages and reviews are in the static HTML and hydrate unchanged', async () => {
    setSiteSnapshotForTests({
      dentists: [{ id: 'd1', firstName: 'Snap', lastName: 'Doctor', role: 'dentist', specializations: ['orthodontics'], bio: 'Snapshot bio', bioTh: 'ประวัติ', imagePath: null }],
      promotions: [{ id: 'p1', icon: 'star', featured: true, titleTh: 'แพ็กเกจ', titleEn: 'Snapshot package', itemsTh: 'a\nb', itemsEn: 'One\nTwo', priceAmount: 2990 }],
      testimonials: [{ id: 'r1', authorNameTh: 'คุณ', authorNameEn: 'Ann', quoteTh: 'ดี', quoteEn: 'Snapshot review text', rating: 5 }],
    })
    await i18n.changeLanguage('en')
    const { html, container } = await hydrate(HomePage, '/en')
    expect(unexpectedErrors()).toEqual([])
    ;['Snap Doctor', 'Snapshot package', 'Snapshot review text', '2,990'].forEach((text) => expect(html).toContain(text))
    expect(html).not.toContain('animate-pulse')
    // Same markup after hydration: no skeleton flash, nothing dropped
    expect(container.querySelector('.animate-pulse')).toBeNull()
    expect(container.textContent).toContain('Snapshot review text')
    expect(container.querySelectorAll('section[aria-busy="true"]')).toHaveLength(0)
  })

  it('services: the built-in list is in the static HTML and stays while the API is slow', async () => {
    const { html, container } = await hydrate(ServicesPage, '/services')
    expect(unexpectedErrors()).toEqual([])
    expect(html).toContain('<ul')
    expect(html).not.toContain('animate-pulse-slow')
    expect(container.querySelectorAll('li h3').length).toBeGreaterThan(3)
    expect(container.querySelector('[role="status"].grid')).toBeNull()
  })

  it('booking (English): service types from the built-in list, no date limits baked into the HTML', async () => {
    await i18n.changeLanguage('en')
    const { html, container } = await hydrate(BookingPage, '/en/booking')
    expect(unexpectedErrors()).toEqual([])
    expect(html).not.toMatch(/<input[^>]*type="date"[^>]*\smin=/)
    const select = container.querySelector('#serviceType')
    expect(select).not.toBeNull()
    expect(select).not.toBeDisabled()
    expect(select.options.length).toBeGreaterThan(2)
    // Today's limits are applied once the client has taken over
    expect(container.querySelector('#preferredDate')).toHaveAttribute('min')
  })

  it('renders a client-only page (no prerendered HTML) with the loading states as before', async () => {
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.appendChild(container)
    await act(async () => {
      createRoot(container).render(ui(ServicesPage, '/services'))
    })
    expect(container.querySelector('[role="status"]')).not.toBeNull()
    expect(container.querySelector('li h3')).toBeNull()
  })
})
