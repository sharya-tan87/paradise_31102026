import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import Footer from './Footer'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))

const PATIENT = { accessToken: 'tok', username: 'patient.anan', role: 'patient' }

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Footer />
    </MemoryRouter>,
  )

describe('Footer', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue(null)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows contact details and quick links to guests', () => {
    renderAt('/about')
    expect(screen.getByRole('navigation', { name: i18n.t('footer.quick_links_title') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: i18n.t('footer.phone') })).toHaveAttribute('href', 'tel:+66886651546')
  })

  it('keeps the full footer for a signed-in patient browsing the public pages', () => {
    useSession.mockReturnValue(PATIENT)
    renderAt('/services')
    expect(screen.getByRole('navigation', { name: i18n.t('footer.quick_links_title') })).toBeInTheDocument()
    expect(screen.getByText(i18n.t('footer.address'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: i18n.t('footer.line_button') })).toBeInTheDocument()
  })

  it('shows only the copyright line inside the signed-in app', () => {
    useSession.mockReturnValue(PATIENT)
    renderAt('/dashboard/patient')
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByText(i18n.t('footer.address'))).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: i18n.t('footer.privacy') })).toBeInTheDocument()
  })

  it('names the booking link "นัดหมาย"', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'นัดหมาย' })).toHaveAttribute('href', '/booking')
    expect(screen.getByRole('link', { name: 'ตรวจสอบสถานะคำขอ' })).toHaveAttribute('href', '/booking/status')
  })
})
