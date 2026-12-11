import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n, { enterDashboardArea, leaveThaiOnlyArea } from '../i18n'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import PatientDashboard from './PatientDashboard'

// The real Header and session store are used; only the network calls are replaced.
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPortalMe: vi.fn(),
  getPortalAppointments: vi.fn(),
  getPortalTreatments: vi.fn(),
  getPortalInvoices: vi.fn(),
  getPublicServices: vi.fn(),
}))

const ok = (data) => Promise.resolve({ success: true, data })
// Thai letters and marks; the baht sign (U+0E3F) is in the same Unicode block and is not a translation gap
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E7F]/

const mockPortal = () => {
  api.getPortalMe.mockImplementation(() => ok({
    user: { id: 'u1', username: 'patient', email: 'patient@example.com', firstName: 'Demo', lastName: 'Patient' },
    patient: { hn: 'HN000123', firstName: 'Demo', lastName: 'Patient', dateOfBirth: '1990-05-01', phone: '081-234-5678' },
  }))
  api.getPortalAppointments.mockImplementation(() => ok({
    linked: true,
    upcoming: [{ id: 'a1', appointmentDate: '2027-01-15', startTime: '10:00', endTime: '11:00', serviceType: 'Teeth Cleaning', status: 'confirmed', dentistName: 'Dr. Smile' }],
    past: [{ id: 'a0', appointmentDate: '2026-06-01', startTime: '14:00', endTime: '14:30', serviceType: 'Orthodontics', status: 'no-show', dentistName: 'Dr. Smile' }],
    requests: [{ requestId: 'REQ-1', preferredDate: '2027-02-01', preferredTime: '15:30', serviceType: 'Dental Implants', status: 'pending', createdAt: '2026-12-01T03:00:00.000Z' }],
  }))
  api.getPortalTreatments.mockImplementation(() => ok({
    linked: true,
    treatments: [{ id: 't1', treatmentDate: '2026-06-01', description: null, procedureCodes: ['D1110'], toothNumbers: ['11'], status: 'in-progress', dentistName: 'Dr. Smile' }],
    procedures: [{ code: 'D1110', label: 'Prophylaxis (Adult)', labelTh: 'ขูดหินปูนและขัดฟัน (ผู้ใหญ่)', patientLabel: 'Scale and clean', patientLabelTh: 'ขูดหินปูน' }],
  }))
  api.getPortalInvoices.mockImplementation(() => ok({
    linked: true,
    outstandingBalance: 1500,
    invoices: [{
      invoiceNumber: 'INV-2026-0001', invoiceDate: '2026-06-01', dueDate: '2026-06-30',
      lineItems: [{ description: 'Scaling and polishing', date: '2026-06-01', cost: 2000 }],
      subtotal: 2000, discount: 0, taxAmount: 0, total: 2000, balance: 1500, paymentStatus: 'partially-paid',
      payments: [{ amount: 500, paymentDate: '2026-06-01', paymentMethod: 'promptpay' }],
    }],
  }))
}

const signIn = (role = 'patient') =>
  api.saveSession({ user: { id: 'u1', username: 'patient', role, firstName: 'Demo', lastName: 'Patient' }, accessToken: 'a', refreshToken: 'r' })

const renderPortal = () => render(
  <MemoryRouter initialEntries={['/dashboard/patient']}>
    <PatientDashboard />
  </MemoryRouter>,
)

const languageToggles = () => screen.getAllByRole('button', { name: /Switch to|เปลี่ยนเป็น/ })

describe('patient portal language', () => {
  beforeEach(async () => {
    leaveThaiOnlyArea()
    await i18n.changeLanguage('th')
    localStorage.removeItem('language')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    mockPortal()
    signIn()
  })
  afterEach(async () => {
    api.clearSession()
    vi.clearAllMocks()
    leaveThaiOnlyArea()
    await i18n.changeLanguage('th')
  })

  it('lets the patient switch the portal to English and back, and stores the choice', async () => {
    renderPortal()
    expect(await screen.findByRole('heading', { level: 1, name: 'ยินดีต้อนรับ คุณDemo Patient' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('th')

    // Desktop and mobile toggles, each a 44px target naming the other language in its own script
    const toggles = languageToggles()
    expect(toggles).toHaveLength(2)
    toggles.forEach((toggle) => {
      expect(toggle).toHaveTextContent('English')
      expect(toggle).toHaveClass('min-h-[44px]', 'min-w-[44px]')
    })

    fireEvent.click(toggles[0])

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
    expect(document.title).toBe('My Account | Paradise Dental Clinic')
    expect(languageToggles()[0]).toHaveTextContent('ไทย')
    expect(languageToggles()[0]).toHaveAccessibleName('Switch to Thai (ไทย)')

    fireEvent.click(languageToggles()[0])
    expect(await screen.findByRole('heading', { level: 1, name: 'ยินดีต้อนรับ คุณDemo Patient' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('th')
    expect(localStorage.getItem('language')).toBe('th')
  })

  it('opens in English for a patient who chose English on the public site', async () => {
    await i18n.changeLanguage('en')
    renderPortal()

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })).toBeInTheDocument()
    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
  })

  it('keeps the English choice when a staff session used the same tab in between', async () => {
    await i18n.changeLanguage('en')
    // A staff member signs in on /dashboard: Thai, without touching the saved choice
    enterDashboardArea('admin')
    expect(i18n.language).toBe('th')
    expect(localStorage.getItem('language')).toBe('en')

    // The patient signs in again and lands straight in the portal
    renderPortal()
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })).toBeInTheDocument()
    expect(i18n.language).toBe('en')
  })

  it('has no Thai left on any English portal screen except the Thai language name on the toggle', async () => {
    await i18n.changeLanguage('en')
    renderPortal()
    await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })
    await waitFor(() => expect(screen.queryAllByTestId('section-loading')).toHaveLength(0))

    const thaiTextNodes = () => {
      const found = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode
        if (THAI.test(node.textContent) && !node.parentElement.closest('[lang="th"]')) found.push(node.textContent)
      }
      document.body.querySelectorAll('[aria-label], [title], [placeholder], [alt]').forEach((element) => {
        ;['aria-label', 'title', 'placeholder', 'alt'].forEach((name) => {
          const value = element.getAttribute(name)
          // "Switch to Thai (ไทย)" names the language in its own script on purpose
          if (value && THAI.test(value) && value !== i18n.t('header.switchToThai')) found.push(`${name}=${value}`)
        })
      })
      return found
    }

    // Appointments tab (requests, upcoming, past), summaries, profile card, header and footer
    expect(thaiTextNodes()).toEqual([])
    expect(screen.getByText('Fri, 15 Jan 2027')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Treatment history/ }))
    expect(await within(screen.getByRole('tabpanel')).findByText('Scale and clean')).toBeInTheDocument()
    expect(thaiTextNodes()).toEqual([])

    fireEvent.click(screen.getByRole('tab', { name: /Invoices/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Show details/ }))
    expect(await screen.findByText(/PromptPay/)).toBeInTheDocument()
    expect(screen.getAllByText('฿1,500.00').length).toBeGreaterThan(0)
    expect(thaiTextNodes()).toEqual([])

    fireEvent.click(screen.getAllByRole('button', { name: 'Change password' })[0])
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Change password$/, hidden: false }))
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('alert').length).toBeGreaterThan(0))
    expect(thaiTextNodes()).toEqual([])
  })

  it('keeps links to public pages in the patient\'s language', async () => {
    await i18n.changeLanguage('en')
    renderPortal()
    await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })

    const bookingLinks = screen.getAllByRole('link').filter((link) => /\/booking$/.test(link.getAttribute('href')))
    expect(bookingLinks.length).toBeGreaterThan(0)
    bookingLinks.forEach((link) => expect(link).toHaveAttribute('href', '/en/booking'))
  })
})
