import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import Header from './Header'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', () => ({ logout: vi.fn() }))

const PUBLIC_HREFS = ['/', '/about', '/services', '/blog', '/contact']

beforeEach(() => localStorage.removeItem('language'))

const STAFF = { accessToken: 'tok', username: 'dr.somchai', role: 'admin' }
const PATIENT = { accessToken: 'tok', username: 'patient.anan', role: 'patient' }
const NAMED_STAFF = { ...STAFF, firstName: 'Somchai', lastName: 'Jaidee' }

const renderHeader = (path, props = {}) => {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Header {...props} />
    </MemoryRouter>,
  )
  return view
}

// Links are rendered twice (desktop nav + mobile menu), so match on href, not translated text.
const hrefsOf = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href'))
const countHref = (href) => hrefsOf().filter((h) => h === href).length
const profileButton = () => screen.queryByRole('button', { name: i18n.t('header.profileMenu') })
// On public pages the language toggle is a link to the same page in the other language; elsewhere a button
const languageLinks = () => screen.queryAllByRole('link', { name: /Switch to|เปลี่ยนเป็น/ })
const languageButtons = () => screen.queryAllByRole('button', { name: /Switch to|เปลี่ยนเป็น/ })
const menuToggle = () => screen.queryByRole('button', { name: i18n.t('header.toggleMenu') })

describe('Header navigation', () => {
  beforeEach(async () => {
    // Staff are forced to Thai on /dashboard; start from Thai so no test depends on language state.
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
  describe('language', () => {
    it('offers a real link to the same page in English on a Thai public route, labelled with the target language', () => {
      useSession.mockReturnValue(STAFF)
      renderHeader('/about')

      // desktop + mobile toggles, both offering English in its own script
      const toggles = languageLinks()
      expect(toggles).toHaveLength(2)
      toggles.forEach((toggle) => {
        expect(toggle).toHaveAttribute('href', '/en/about')
        expect(toggle).toHaveAttribute('hreflang', 'en')
        expect(toggle).toHaveTextContent('English')
        expect(toggle.querySelector('[lang="en"]')).not.toBeNull()
      })
      expect(languageButtons()).toHaveLength(0)
    })

    it('links back to the Thai URL from an English page, and keeps the query string', async () => {
      await i18n.changeLanguage('en')
      renderHeader('/en/blog?category=surgery')
      expect(languageLinks().map((link) => link.getAttribute('href'))).toEqual(['/blog?category=surgery', '/blog?category=surgery'])
      expect(languageLinks()[0]).toHaveTextContent('ไทย')
    })

    it('maps the home page and nested pages', () => {
      const home = renderHeader('/')
      expect(languageLinks()[0]).toHaveAttribute('href', '/en')
      home.unmount()
      renderHeader('/blog/scaling')
      expect(languageLinks()[0]).toHaveAttribute('href', '/en/blog/scaling')
    })

    it('does not switch the stored language by itself: the URL change does (LanguageSync)', () => {
      renderHeader('/about')
      fireEvent.click(languageLinks()[0])
      expect(i18n.language).toBe('th')
    })

    it('falls back to a button on pages that have no URL per language (login)', () => {
      renderHeader('/login')
      expect(languageLinks()).toHaveLength(0)
      const buttons = languageButtons()
      expect(buttons).toHaveLength(2)

      fireEvent.click(buttons[0])
      expect(i18n.language).toBe('en')
      expect(localStorage.getItem('language')).toBe('en')
    })

    it('forces Thai on /dashboard without overwriting the saved choice, and restores it on public pages', () => {
      useSession.mockReturnValue(STAFF)
      i18n.changeLanguage('en')
      expect(localStorage.getItem('language')).toBe('en')

      const dashboard = renderHeader('/dashboard/admin')
      expect(i18n.language).toBe('th')
      expect(localStorage.getItem('language')).toBe('en')
      dashboard.unmount()

      renderHeader('/about')
      expect(i18n.language).toBe('en')
    })

    it.each(['staff', 'dentist', 'manager', 'admin'])('keeps %s in Thai under /dashboard even when the saved choice is English, with no language control', (role) => {
      useSession.mockReturnValue({ ...STAFF, role })
      i18n.changeLanguage('en')

      const dashboard = renderHeader('/dashboard/patients', { appShell: true })
      expect(i18n.language).toBe('th')
      expect(document.documentElement.lang).toBe('th')
      expect(localStorage.getItem('language')).toBe('en')
      expect(languageButtons()).toHaveLength(0)
      expect(languageLinks()).toHaveLength(0)
      expect(screen.queryByText('TH')).not.toBeInTheDocument()
      dashboard.unmount()

      renderHeader('/')
      expect(i18n.language).toBe('en')
    })

    it('leaves a patient in their own language in the portal and offers the toggle on mobile and desktop', () => {
      useSession.mockReturnValue(PATIENT)
      i18n.changeLanguage('en')
      renderHeader('/dashboard/patient')

      expect(i18n.language).toBe('en')
      expect(document.documentElement.lang).toBe('en')
      // No URL per language under /dashboard: desktop + mobile buttons, naming the target language in its own script
      expect(languageLinks()).toHaveLength(0)
      const toggles = languageButtons()
      expect(toggles).toHaveLength(2)
      toggles.forEach((toggle) => {
        expect(toggle).toHaveAccessibleName(i18n.t('header.switchToThai'))
        expect(toggle).toHaveTextContent('ไทย')
        expect(toggle.querySelector('[lang="th"]')).not.toBeNull()
        expect(toggle).toHaveClass('min-h-[44px]', 'min-w-[44px]')
      })
    })

    it('switches and stores the patient\'s choice from the portal toggle', () => {
      useSession.mockReturnValue(PATIENT)
      renderHeader('/dashboard/patient')
      expect(i18n.language).toBe('th')

      fireEvent.click(languageButtons()[0])
      expect(i18n.language).toBe('en')
      expect(document.documentElement.lang).toBe('en')
      expect(localStorage.getItem('language')).toBe('en')
      expect(languageButtons()[0]).toHaveTextContent('ไทย')

      fireEvent.click(languageButtons()[0])
      expect(i18n.language).toBe('th')
      expect(localStorage.getItem('language')).toBe('th')
    })

    it('shows the toggle to a patient in the compact app-shell header too', () => {
      useSession.mockReturnValue(PATIENT)
      renderHeader('/dashboard/patient', { appShell: true })
      expect(languageButtons()).toHaveLength(1)
    })

    it('does not change the language under /dashboard while nobody is signed in (role unknown)', () => {
      i18n.changeLanguage('en')
      renderHeader('/dashboard/patient')
      expect(i18n.language).toBe('en')
      expect(languageButtons()).toHaveLength(0)
    })

    it('follows the account in the same tab: patient in English, then staff in Thai, then the public choice again', () => {
      i18n.changeLanguage('en')
      useSession.mockReturnValue(PATIENT)
      const portal = renderHeader('/dashboard/patient')
      expect(i18n.language).toBe('en')

      // Signing out on the page keeps the language; the next account's role decides
      useSession.mockReturnValue(null)
      portal.rerender(<MemoryRouter initialEntries={['/dashboard/patient']}><Header /></MemoryRouter>)
      expect(i18n.language).toBe('en')
      portal.unmount()

      useSession.mockReturnValue(STAFF)
      const staff = renderHeader('/dashboard/admin', { appShell: true })
      expect(i18n.language).toBe('th')
      expect(localStorage.getItem('language')).toBe('en')

      // Staff signs out while still on the dashboard: stays Thai until the page is left
      useSession.mockReturnValue(null)
      staff.rerender(<MemoryRouter initialEntries={['/dashboard/admin']}><Header appShell /></MemoryRouter>)
      expect(i18n.language).toBe('th')
      staff.unmount()

      renderHeader('/')
      expect(i18n.language).toBe('en')
    })

    it('undoes Thai forced by a staff session when a patient opens the portal without passing a public page', () => {
      i18n.changeLanguage('en')
      useSession.mockReturnValue(STAFF)
      const staff = renderHeader('/dashboard/admin', { appShell: true })
      expect(i18n.language).toBe('th')
      staff.unmount()

      useSession.mockReturnValue(PATIENT)
      renderHeader('/dashboard/patient')
      expect(i18n.language).toBe('en')
      expect(localStorage.getItem('language')).toBe('en')
    })
  })

  describe('account menu', () => {
    it('is a menu button and shows the display name when the account has one', () => {
      useSession.mockReturnValue(NAMED_STAFF)
      renderHeader('/about')

      expect(profileButton()).toHaveAttribute('aria-haspopup', 'menu')
      expect(profileButton()).toHaveTextContent('Somchai Jaidee')
      expect(profileButton()).not.toHaveTextContent(NAMED_STAFF.username)
    })

    it('labels the account link "My Account" for patients', () => {
      useSession.mockReturnValue(PATIENT)
      renderHeader('/services')

      const accountLink = screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/dashboard/patient')
      expect(accountLink).toHaveTextContent(i18n.t('patientDashboard.pageTitle'))
    })

    it('styles logout as a neutral action, not in danger red', () => {
      useSession.mockReturnValue(STAFF)
      renderHeader('/about')

      const logoutButton = screen.getByRole('button', { name: i18n.t('header.logout') })
      expect(logoutButton.className).not.toMatch(/status-danger/)
    })
  })

  describe('booking button', () => {
    it('uses an 8px radius and the soft brand shadow', () => {
      renderHeader('/')
      screen
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href') === '/booking')
        .forEach((link) => {
          expect(link).toHaveClass('rounded-lg', 'shadow-soft')
          expect(link).not.toHaveClass('rounded-full')
        })
    })
  })

  describe('mobile menu', () => {
    it('locks page scroll while open', () => {
      renderHeader('/')
      fireEvent.click(menuToggle())
      expect(document.body).toHaveClass('overflow-hidden')

      fireEvent.click(menuToggle())
      expect(document.body).not.toHaveClass('overflow-hidden')
    })

    it('closes when focus moves outside the header', () => {
      renderHeader('/')
      const outside = document.createElement('button')
      document.body.appendChild(outside)

      fireEvent.click(menuToggle())
      expect(menuToggle()).toHaveAttribute('aria-expanded', 'true')

      fireEvent.blur(menuToggle(), { relatedTarget: outside })
      expect(menuToggle()).toHaveAttribute('aria-expanded', 'false')
      outside.remove()
    })
  })

  describe('app shell (DashboardLayout)', () => {
    it('has no hamburger of its own but keeps the account menu', () => {
      useSession.mockReturnValue(STAFF)
      renderHeader('/dashboard/admin', { appShell: true })

      expect(menuToggle()).not.toBeInTheDocument()
      expect(profileButton()).toBeInTheDocument()
      expect(countHref('/booking')).toBe(0)
    })
  })
})
