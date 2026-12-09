import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import PatientDashboard from './PatientDashboard'

// The real session store is used; only the network calls are replaced.
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPortalMe: vi.fn(),
  getPortalAppointments: vi.fn(),
  getPortalTreatments: vi.fn(),
  getPortalInvoices: vi.fn(),
  getPublicServices: vi.fn(),
}))

// The real Header switches signed-in pages to Thai; stub it so the English copy can be asserted too
// (the Thai rendering patients actually see is covered by the last test).
vi.mock('../components/Header', () => ({ default: () => null }))

const ok = (data) => Promise.resolve({ success: true, data })

const ME_LINKED = {
  user: { id: 'u1', username: 'patient', email: 'patient@paradisedental.com', firstName: 'Demo', lastName: 'Patient' },
  patient: {
    hn: 'HN000123', title: 'Mr.', firstName: 'Somchai', lastName: 'Jaidee', dateOfBirth: '1990-05-01',
    gender: 'male', phone: '081-234-5678', email: 'somchai@example.com', address: 'Rayong',
  },
}

const APPOINTMENTS_LINKED = {
  linked: true,
  upcoming: [
    { id: 'a2', appointmentDate: '2027-01-20', startTime: '13:00', endTime: '13:30', serviceType: 'General Checkup', status: 'scheduled', dentistName: null },
    { id: 'a1', appointmentDate: '2027-01-15', startTime: '10:00', endTime: '11:00', serviceType: 'Teeth Cleaning', status: 'confirmed', dentistName: 'Dr. Smile' },
  ],
  past: [
    { id: 'a0', appointmentDate: '2026-06-01', startTime: '14:00', endTime: '14:30', serviceType: 'Orthodontics', status: 'completed', dentistName: 'Dr. Smile' },
  ],
  requests: [
    { requestId: 'REQ-1', preferredDate: '2027-02-01', preferredTime: '15:30', serviceType: 'Dental Implants', status: 'pending', createdAt: '2026-12-01T03:00:00.000Z' },
  ],
}

const TREATMENTS_LINKED = {
  linked: true,
  treatments: [
    { id: 't1', treatmentDate: '2026-06-01', description: 'Scaling and polishing', procedureCodes: ['D1110'], toothNumbers: ['11', '12'], status: 'completed', dentistName: 'Dr. Smile' },
  ],
}

const INVOICES_LINKED = {
  linked: true,
  outstandingBalance: 1500,
  invoices: [
    {
      invoiceNumber: 'INV-2026-0001',
      invoiceDate: '2026-06-01',
      dueDate: '2026-06-30',
      lineItems: [{ treatmentId: 't1', description: 'Scaling and polishing', date: '2026-06-01', cost: 2000 }],
      total: 2000,
      balance: 1500,
      paymentStatus: 'partially-paid',
      payments: [{ amount: 500, paymentDate: '2026-06-01', paymentMethod: 'cash' }],
    },
  ],
}

const mockLinkedPatient = () => {
  api.getPortalMe.mockImplementation(() => ok(ME_LINKED))
  api.getPortalAppointments.mockImplementation(() => ok(APPOINTMENTS_LINKED))
  api.getPortalTreatments.mockImplementation(() => ok(TREATMENTS_LINKED))
  api.getPortalInvoices.mockImplementation(() => ok(INVOICES_LINKED))
}

const renderPortal = () => render(
  <MemoryRouter initialEntries={['/dashboard/patient']}>
    <PatientDashboard />
  </MemoryRouter>,
)

describe('PatientDashboard (patient portal)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    // A session saved before the login response carried names: username only
    api.saveSession({ user: { id: 'u1', username: 'patient', role: 'patient', email: 'patient@paradisedental.com' }, accessToken: 'a', refreshToken: 'r' })
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('greets the patient by name and shows balance, next appointment, profile and the three record sections', async () => {
    mockLinkedPatient()
    renderPortal()

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Demo Patient!' })).toBeInTheDocument()
    // The stored session picks up the real name so the header greets the patient too
    await waitFor(() => expect(api.getStoredUser()).toMatchObject({ firstName: 'Demo', lastName: 'Patient' }))
    expect(document.title).toBe('My Account | Paradise Dental Clinic')
    expect(screen.getByRole('link', { name: /Book an appointment/ })).toHaveAttribute('href', '/booking')
    expect(screen.queryByText(i18n.t('patientDashboard.linkNotice.title'))).not.toBeInTheDocument()

    const balance = await screen.findByRole('region', { name: 'Outstanding balance' })
    expect(await within(balance).findByText('฿1,500.00')).toBeInTheDocument()

    // Earliest upcoming appointment, not the first one in the response
    const next = screen.getByRole('region', { name: 'Next appointment' })
    expect(within(next).getByText(/15 January 2027/)).toBeInTheDocument()
    expect(within(next).getByText(/10:00–11:00 • Teeth Cleaning/)).toBeInTheDocument()

    const profile = screen.getByRole('complementary', { name: 'My Profile' })
    expect(within(profile).getByText('HN000123')).toBeInTheDocument()
    expect(within(profile).getByText('081-234-5678')).toBeInTheDocument()
    expect(within(profile).getByText('1 May 1990')).toBeInTheDocument()

    // Appointments tab (selected by default): pending requests, upcoming and past
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Appointments', 'Treatment history', 'Invoices'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    const appointmentsPanel = screen.getByRole('tabpanel')
    expect(within(appointmentsPanel).getByRole('heading', { name: 'Awaiting confirmation' })).toBeInTheDocument()
    expect(within(appointmentsPanel).getByText('Dental Implants')).toBeInTheDocument()
    expect(within(appointmentsPanel).getByText('Pending')).toBeInTheDocument()
    expect(within(appointmentsPanel).getByRole('heading', { name: 'Past' })).toBeInTheDocument()
    expect(within(appointmentsPanel).getByText('Orthodontics')).toBeInTheDocument()

    // Treatment history
    fireEvent.click(screen.getByRole('tab', { name: 'Treatment history' }))
    const treatmentsPanel = screen.getByRole('tabpanel')
    expect(within(treatmentsPanel).getByText('Scaling and polishing')).toBeInTheDocument()
    expect(within(treatmentsPanel).getByText(/Teeth: 11, 12/)).toBeInTheDocument()

    // Invoices: summary row, then line items and payments on demand
    fireEvent.click(within(balance).getByRole('button', { name: 'View invoices' }))
    expect(screen.getByRole('tab', { name: 'Invoices' })).toHaveAttribute('aria-selected', 'true')
    const invoicesPanel = screen.getByRole('tabpanel')
    expect(within(invoicesPanel).getByText('Invoice INV-2026-0001')).toBeInTheDocument()
    expect(within(invoicesPanel).getByText('฿2,000.00')).toBeInTheDocument()
    expect(within(invoicesPanel).getByText('Partially paid')).toBeInTheDocument()
    expect(within(invoicesPanel).queryByText(/Cash/)).not.toBeInTheDocument()

    const toggle = within(invoicesPanel).getByRole('button', { name: /Show details/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(invoicesPanel).getByText(/Cash/)).toBeInTheDocument()
    expect(within(invoicesPanel).getByText('฿500.00')).toBeInTheDocument()
    expect(within(invoicesPanel).getAllByText('Scaling and polishing')).toHaveLength(1)
  })

  it('explains an unlinked account, offers the clinic phone and still lists pending requests', async () => {
    api.getPortalMe.mockImplementation(() => ok({ user: ME_LINKED.user, patient: null }))
    api.getPortalAppointments.mockImplementation(() => ok({
      linked: false, upcoming: [], past: [], requests: APPOINTMENTS_LINKED.requests,
    }))
    api.getPortalTreatments.mockImplementation(() => ok({ linked: false, treatments: [] }))
    api.getPortalInvoices.mockImplementation(() => ok({ linked: false, outstandingBalance: 0, invoices: [] }))
    renderPortal()

    expect(await screen.findByText(i18n.t('patientDashboard.linkNotice.title'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 088-665-1546' })).toHaveAttribute('href', 'tel:0886651546')

    expect(await screen.findByText('Dental Implants')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Next appointment' }))
      .getByText(/Your request for .* is awaiting confirmation/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Outstanding balance' }))
      .getByText(i18n.t('patientDashboard.summary.notLinked'))).toBeInTheDocument()

    const profile = screen.getByRole('complementary', { name: 'My Profile' })
    expect(within(profile).queryByText(i18n.t('patientDashboard.hn'))).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Treatment history' }))
    expect(screen.getByText(i18n.t('patientDashboard.treatments.notLinked'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Invoices' }))
    expect(screen.getByText(i18n.t('patientDashboard.invoices.notLinked'))).toBeInTheDocument()
  })

  it('shows an error for a section that failed and loads it again on retry', async () => {
    mockLinkedPatient()
    api.getPortalInvoices
      .mockImplementationOnce(() => Promise.reject({ status: 500, message: 'Server unavailable', details: [] }))
    renderPortal()

    fireEvent.click(await screen.findByRole('tab', { name: 'Invoices' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your invoices could not be loaded')
    expect(alert).toHaveTextContent('Server unavailable')
    // The other sections are unaffected
    expect(await screen.findByText('HN000123')).toBeInTheDocument()

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Invoice INV-2026-0001')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(api.getPortalInvoices).toHaveBeenCalledTimes(2)
  })

  it('follows the selected language for dates and labels', async () => {
    mockLinkedPatient()
    await i18n.changeLanguage('th')
    renderPortal()

    expect(await screen.findByRole('heading', { level: 1, name: 'ยินดีต้อนรับ คุณDemo Patient' })).toBeInTheDocument()
    expect(document.title).toBe('บัญชีของฉัน | Paradise Dental Clinic')
    const next = screen.getByRole('region', { name: 'นัดหมายครั้งถัดไป' })
    expect(await within(next).findByText(/15 มกราคม/)).toBeInTheDocument()
  })
})
