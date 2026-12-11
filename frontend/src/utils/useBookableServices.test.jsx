import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import BookingPage from '../pages/BookingPage'
import AppointmentFormModal from '../components/AppointmentFormModal'
import ViewDetailsModal from '../components/ViewDetailsModal'
import { resetBookableServicesCache } from './useBookableServices'

vi.mock('./useSession', () => ({ default: () => null })) // a visitor, not signed in
vi.mock('../components/Header', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  getPublicServices: vi.fn(),
  submitAppointmentRequest: vi.fn(),
  getDentists: vi.fn(),
  searchPatients: vi.fn(),
}))

const MANAGED = [
  { id: 's1', name: 'General Checkup', nameTh: 'ตรวจสุขภาพฟันทั่วไป', duration: 30 },
  { id: 's2', name: 'Root Canal Treatment', nameTh: 'รักษารากฟัน', duration: 90 },
  { id: 's3', name: 'Night Guard', nameTh: null, duration: 30 },
]

beforeEach(async () => {
  resetBookableServicesCache()
  api.getDentists.mockResolvedValue([])
  await i18n.changeLanguage('th')
})
afterEach(() => vi.clearAllMocks())

const serviceSelect = () => screen.getByLabelText(i18n.t('booking.form.service'), { exact: false })
const optionLabels = (select) => within(select).getAllByRole('option').map((option) => option.textContent)

describe('public booking form services', () => {
  it('offers the active services from Service Management in Thai, with "Other" last', async () => {
    api.getPublicServices.mockResolvedValue(MANAGED)
    render(<MemoryRouter><BookingPage /></MemoryRouter>)

    await waitFor(() => expect(serviceSelect()).not.toBeDisabled())
    expect(optionLabels(serviceSelect())).toEqual([
      i18n.t('booking.form.servicePlaceholder'),
      'ตรวจสุขภาพฟันทั่วไป',
      'รักษารากฟัน',
      'Night Guard', // no Thai name: the English name is shown
      i18n.t('booking.services.other'),
    ])
    // The stored value is the service's English name
    expect(within(serviceSelect()).getByRole('option', { name: 'รักษารากฟัน' })).toHaveValue('Root Canal Treatment')
    // A removed fixed type is no longer offered
    expect(within(serviceSelect()).queryByRole('option', { name: i18n.t('booking.services.ortho') })).not.toBeInTheDocument()
  })

  it('uses English names in English', async () => {
    await i18n.changeLanguage('en')
    api.getPublicServices.mockResolvedValue(MANAGED)
    render(<MemoryRouter><BookingPage /></MemoryRouter>)

    await waitFor(() => expect(serviceSelect()).not.toBeDisabled())
    expect(optionLabels(serviceSelect())).toContain('Root Canal Treatment')
  })

  it.each([
    ['the list cannot be loaded', () => api.getPublicServices.mockRejectedValue({ status: 429 })],
    ['the clinic has no active services', () => api.getPublicServices.mockResolvedValue([])],
  ])('falls back to the fixed list when %s, so booking still works', async (_case, arrange) => {
    arrange()
    render(<MemoryRouter><BookingPage /></MemoryRouter>)

    await waitFor(() => expect(serviceSelect()).not.toBeDisabled())
    expect(optionLabels(serviceSelect())).toEqual([
      i18n.t('booking.form.servicePlaceholder'),
      i18n.t('booking.services.general'),
      i18n.t('booking.services.cleaning'),
      i18n.t('booking.services.cosmetic'),
      i18n.t('booking.services.ortho'),
      i18n.t('booking.services.implants'),
      i18n.t('booking.services.other'),
    ])
  })

  it('shows a loading state while the services load', () => {
    api.getPublicServices.mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter><BookingPage /></MemoryRouter>)

    expect(serviceSelect()).toBeDisabled()
    expect(serviceSelect()).toHaveAttribute('aria-busy', 'true')
    expect(within(serviceSelect()).getByRole('option', { name: i18n.t('booking.form.servicesLoading') })).toBeInTheDocument()
  })
})

describe('stored service values', () => {
  it.each([
    ['a managed service, in the UI language', 'Root Canal Treatment', 'รักษารากฟัน'],
    ['an old fixed type (e.g. REQ-2026-00001)', 'Orthodontics', i18n.getFixedT('th')('booking.services.ortho')],
    ['a service that no longer exists', 'Laser Whitening', 'Laser Whitening'],
  ])('labels %s', async (_case, stored, expected) => {
    api.getPublicServices.mockResolvedValue(MANAGED)
    render(<ViewDetailsModal isOpen onClose={vi.fn()} request={{ requestId: 'REQ-2026-00001', name: 'A', phone: '0812345678', preferredDate: '2026-12-20', preferredTime: '10:00', serviceType: stored, status: 'pending' }} />)

    expect(await screen.findByText(expected)).toBeInTheDocument()
  })

  it('keeps an appointment\'s old service selected when editing, even though it is no longer offered', async () => {
    api.getPublicServices.mockResolvedValue(MANAGED)
    render(
      <AppointmentFormModal
        isOpen
        isEditMode
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialData={{ id: 'a1', patientHN: 'HN1', patient: { hn: 'HN1', firstName: 'A' }, appointmentDate: '2026-12-20', startTime: '10:00', endTime: '11:00', serviceType: 'Cosmetic Dentistry', status: 'scheduled' }}
      />,
    )
    // The label ends with an aria-hidden required marker (" *")
    const select = screen.getByLabelText(i18n.t('appointmentForm.serviceTypeLabel'), { exact: false })

    await waitFor(() => expect(within(select).getByRole('option', { name: 'รักษารากฟัน' })).toBeInTheDocument())
    expect(select).toHaveValue('Cosmetic Dentistry')
    expect(within(select).getByRole('option', { name: i18n.t('booking.services.cosmetic') })).toBeInTheDocument()
    fireEvent.change(select, { target: { value: 'Root Canal Treatment' } })
    expect(select).toHaveValue('Root Canal Treatment')
  })
})
