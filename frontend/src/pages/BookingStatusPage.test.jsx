import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import th from '../locales/th.json'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import BookingStatusPage from './BookingStatusPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getAppointmentRequestStatus: vi.fn(),
  getPublicServices: vi.fn(),
}))

const renderPage = (search = '') => render(
  <MemoryRouter initialEntries={[`/booking/status${search}`]}>
    <BookingStatusPage />
  </MemoryRouter>,
)

const field = (label) => screen.getByLabelText(new RegExp(`^${label}`))

const lookUp = (copy, { reference, phone }) => {
  if (reference !== undefined) fireEvent.change(field(copy.bookingStatus.reference), { target: { value: reference } })
  fireEvent.change(field(copy.bookingStatus.phone), { target: { value: phone } })
  fireEvent.click(screen.getByRole('button', { name: copy.bookingStatus.submit }))
}

const longDate = (year, monthIndex, day, locale) =>
  new Date(year, monthIndex, day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

const FOUND = {
  requestId: 'REQ-2026-00042',
  status: 'confirmed',
  preferredDate: '2027-01-15',
  preferredTime: '10:00',
  serviceType: 'Teeth Cleaning',
  createdAt: '2026-12-01T03:00:00.000Z',
  appointment: { appointmentDate: '2027-01-16', startTime: '13:00:00', endTime: '13:30:00', status: 'confirmed' },
}

describe('BookingStatusPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    api.clearSession()
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('prefills the reference from ?ref', () => {
    renderPage('?ref=req-2026-00042')
    expect(screen.getByRole('heading', { level: 1, name: en.bookingStatus.title })).toBeInTheDocument()
    expect(field(en.bookingStatus.reference)).toHaveValue('REQ-2026-00042')
    expect(field(en.bookingStatus.phone)).toHaveValue('')
  })

  it('shows the status, what was requested and the confirmed appointment', async () => {
    api.getAppointmentRequestStatus.mockResolvedValue({ success: true, data: FOUND })
    renderPage('?ref=REQ-2026-00042')
    lookUp(en, { phone: '0812345678' })

    expect(await screen.findByRole('heading', { name: en.bookingStatus.result.title })).toBeInTheDocument()
    expect(api.getAppointmentRequestStatus).toHaveBeenCalledWith({ requestId: 'REQ-2026-00042', phone: '0812345678' })
    expect(screen.getByText(en.bookingStatus.explain.confirmed)).toBeInTheDocument()
    expect(screen.getAllByText(en.queueDashboard.filter.confirmed).length).toBeGreaterThan(0)
    expect(screen.getByText('REQ-2026-00042')).toBeInTheDocument()

    // Requested details
    expect(screen.getByText(longDate(2027, 0, 15, 'en-GB'))).toBeInTheDocument()
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByText(en.booking.services.cleaning)).toBeInTheDocument()

    // Confirmed appointment
    expect(screen.getByRole('heading', { name: en.bookingStatus.result.appointmentTitle })).toBeInTheDocument()
    expect(screen.getByText(longDate(2027, 0, 16, 'en-GB'))).toBeInTheDocument()
    expect(screen.getByText('13:00–13:30')).toBeInTheDocument()
  })

  it('explains a pending request without an appointment, in Thai dates', async () => {
    await i18n.changeLanguage('th')
    api.getAppointmentRequestStatus.mockResolvedValue({
      success: true, data: { ...FOUND, status: 'pending', appointment: null },
    })
    renderPage()
    lookUp(th, { reference: ' req-2026-00042 ', phone: '081-234-5678' })

    expect(await screen.findByText(th.bookingStatus.explain.pending)).toBeInTheDocument()
    expect(api.getAppointmentRequestStatus).toHaveBeenCalledWith({ requestId: 'REQ-2026-00042', phone: '0812345678' })
    expect(screen.queryByRole('heading', { name: th.bookingStatus.result.appointmentTitle })).not.toBeInTheDocument()
    expect(screen.getByText(longDate(2027, 0, 15, 'th-TH'))).toBeInTheDocument()
  })

  it('shows a friendly message when nothing matches', async () => {
    api.getAppointmentRequestStatus.mockRejectedValue({
      status: 404, code: 'REQUEST_NOT_FOUND', message: en.errors.codes.REQUEST_NOT_FOUND, details: [],
    })
    renderPage('?ref=REQ-2026-00099')
    lookUp(en, { phone: '0812345678' })

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent(en.bookingStatus.notFound.title)
    expect(notice).toHaveTextContent(en.bookingStatus.notFound.body)
    expect(screen.queryByRole('heading', { name: en.bookingStatus.result.title })).not.toBeInTheDocument()
  })

  it('shows the rate limit message', async () => {
    api.getAppointmentRequestStatus.mockRejectedValue({
      status: 429, code: 'STATUS_RATE_LIMITED', message: en.errors.codes.STATUS_RATE_LIMITED, details: [],
    })
    renderPage('?ref=REQ-2026-00042')
    lookUp(en, { phone: '0812345678' })

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent(en.bookingStatus.rateLimitedTitle)
    expect(notice).toHaveTextContent(en.errors.codes.STATUS_RATE_LIMITED)
  })

  it('validates the phone number before looking up', async () => {
    renderPage('?ref=REQ-2026-00042')
    lookUp(en, { phone: '12345' })

    expect(await screen.findByText(en.booking.errors.phone)).toBeInTheDocument()
    expect(api.getAppointmentRequestStatus).not.toHaveBeenCalled()
  })
})
