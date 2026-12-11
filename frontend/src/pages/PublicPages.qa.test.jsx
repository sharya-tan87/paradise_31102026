import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { clearSession } from '../services/api'
import businessConfig from '../config/business'
import ContactPage from './ContactPage'
import UnauthorizedPage from './UnauthorizedPage'

const renderAt = (path, element) => render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>)

describe('public page QA fixes', () => {
  beforeEach(() => {
    clearSession()
  })

  it('shows the Thai contact address without blank form fields and keeps the phone number on one line', async () => {
    await i18n.changeLanguage('th')
    const { container } = renderAt('/contact', <ContactPage />)

    // Plain text/selector queries: role queries are slow on this large page under load
    const addressText = screen.getByText('ที่อยู่', { selector: 'h2' }).parentElement.textContent
    expect(addressText).toContain('63/1-2 ซอย 4 ถ.เทศบาล 3')
    expect(addressText).not.toMatch(/หมู่\s*–|หมู่บ้าน\s*–/)

    const phoneLinks = [...container.querySelectorAll(`a[href="${businessConfig.clinic.phoneHref}"]`)]
    expect(phoneLinks.some((link) => link.textContent === businessConfig.clinic.phone && link.className.includes('whitespace-nowrap'))).toBe(true)
  })

  it('gives a visitor on the unauthorized page the site navigation and footer', async () => {
    await i18n.changeLanguage('en')
    renderAt('/unauthorized', <UnauthorizedPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Access Denied' })).toBeInTheDocument()
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByRole('link', { name: 'Home' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in as a different user' })).toBeInTheDocument()
  })

  it('titles the About standards in Thai on the Thai site', async () => {
    await i18n.changeLanguage('th')
    for (const key of ['sterilization', 'technology', 'service']) {
      expect(i18n.t(`about.standards.${key}.title`)).toMatch(/[฀-๿]/)
    }
  })
})
