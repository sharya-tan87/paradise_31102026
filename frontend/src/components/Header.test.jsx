import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import Header from './Header'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', () => ({ logout: vi.fn() }))

const PUBLIC_HREFS = ['/', '/about', '/services', '/blog', '/contact']

const STAFF = { accessToken: 'tok', username: 'dr.somchai', role: 'admin' }
const PATIENT = { accessToken: 'tok', username: 'patient.anan', role: 'patient' }

const renderHeader = (path) => {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
    </MemoryRouter>,
  )
  return view
}

// Links are rendered twice (desktop nav + mobile menu), so match on href, not translated text.
const hrefsOf = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href'))
const countHref = (href) => hrefsOf().filter((h) => h === href).length
const profileButton = () => screen.queryByRole('button', { name: i18n.t('header.profileMenu') })

describe('Header navigation', () => {
  beforeEach(async () => {
    // Authenticated users force Thai; start from Thai so no test depends on language state.
    await i18n.changeLanguage('th')
    useSession.mockReturnValue(null)
  })

  afterEach(async () => {
    vi.clearAllMocks()
    await i18n.changeLanguage('th')
  })

  describe('guest on a public route', () => {
    it.each(['/', '/blog'])('shows the public nav, login and booking links on %s', (path) => {
      renderHeader(path)

      PUBLIC_HREFS.forEach((href) => {
        // Home "/" also matches the logo link, so only require at least two for the rest
        expect(countHref(href), href).toBeGreaterThanOrEqual(2)
      })
      expect(countHref('/login')).toBeGreaterThan(0)
      expect(countHref('/booking')).toBeGreaterThan(0)
      expect(profileButton()).not.toBeInTheDocument()
    })
  })

  describe('logged-in staff on a public route (regression: nav vanished after login)', () => {
    beforeEach(() => useSession.mockReturnValue(STAFF))

    it('still shows the five public nav links', () => {
      renderHeader('/about')

      // desktop nav + mobile menu
      PUBLIC_HREFS.filter((h) => h !== '/').forEach((href) => {
        expect(countHref(href), href).toBe(2)
      })
      // "/" = logo + desktop Home + mobile Home
      expect(countHref('/')).toBe(3)
    })

    it('shows the profile menu with the username and no login or booking link', () => {
      renderHeader('/about')

      expect(profileButton()).toBeInTheDocument()
      expect(profileButton()).toHaveTextContent(STAFF.username)
      expect(countHref('/login')).toBe(0)
      expect(countHref('/booking')).toBe(0)
    })
  })

  describe('logged-in patient on a public route', () => {
    it('shows the public nav links and the booking link', () => {
      useSession.mockReturnValue(PATIENT)
      renderHeader('/services')

      PUBLIC_HREFS.filter((h) => h !== '/').forEach((href) => {
        expect(countHref(href), href).toBe(2)
      })
      expect(countHref('/booking')).toBeGreaterThan(0)
      expect(profileButton()).toHaveTextContent(PATIENT.username)
      expect(countHref('/login')).toBe(0)
    })
  })

  describe('logged-in user on a management route', () => {
    it.each(['/dashboard/admin', '/dashboard/patients'])('hides the public nav on %s but keeps the profile menu', (path) => {
      useSession.mockReturnValue(STAFF)
      renderHeader(path)

      PUBLIC_HREFS.filter((h) => h !== '/').forEach((href) => {
        expect(countHref(href), href).toBe(0)
      })
      // Only the logo remains as a link to "/"
      expect(countHref('/')).toBe(1)
      expect(profileButton()).toBeInTheDocument()
      expect(profileButton()).toHaveTextContent(STAFF.username)
    })
  })

  describe('container width', () => {
    it('uses the max-w-7xl wrapper on a public route while logged in', () => {
      useSession.mockReturnValue(STAFF)
      const { container } = renderHeader('/about')

      const wrapper = container.querySelector('header > div')
      expect(wrapper).toHaveClass('max-w-7xl')
      expect(wrapper).not.toHaveClass('w-full')
    })

    it('uses the full-width wrapper on a dashboard route', () => {
      useSession.mockReturnValue(STAFF)
      const { container } = renderHeader('/dashboard/admin')

      const wrapper = container.querySelector('header > div')
      expect(wrapper).toHaveClass('w-full')
      expect(wrapper).not.toHaveClass('max-w-7xl')
    })
  })
})
