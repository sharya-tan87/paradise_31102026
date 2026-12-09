import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import BookingPage from './BookingPage'

// The real session store is used; only the network calls are replaced.
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPortalMe: vi.fn(),
  getPublicServices: vi.fn(),
  submitAppointmentRequest: vi.fn(),
}))

const ME = {
  user: { id: 'u1', username: 'patient', email: 'account@example.com', firstName: 'Demo', lastName: 'Patient' },
  patient: { hn: 'HN000123', firstName: 'Somchai', lastName: 'Jaidee', phone: '0812345678', email: null },
}

const field = (id) => document.getElementById(id)

const renderBooking = () => render(
  <MemoryRouter initialEntries={['/booking']}>
    <BookingPage />
  </MemoryRouter>,
)

const signInAs = (role) => api.saveSession({ user: { id: 'u1', username: role, role }, accessToken: 'a', refreshToken: 'r' })

describe('BookingPage prefill', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    api.clearSession()
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('makes no portal request and leaves the form empty for a visitor', async () => {
    renderBooking()
    await waitFor(() => expect(api.getPublicServices).toHaveBeenCalled())
    expect(api.getPortalMe).not.toHaveBeenCalled()
    expect(field('name')).toHaveValue('')
    expect(field('phone')).toHaveValue('')
    expect(field('email')).toHaveValue('')
    expect(document.title).toBe('Book Appointment | Paradise Dental Clinic')
  })

  it('does not ask the portal for staff accounts', async () => {
    signInAs('staff')
    renderBooking()
    await waitFor(() => expect(api.getPublicServices).toHaveBeenCalled())
    expect(api.getPortalMe).not.toHaveBeenCalled()
  })

  it('fills name and phone from the patient record and email from the account for a signed-in patient', async () => {
    signInAs('patient')
    api.getPortalMe.mockResolvedValue({ success: true, data: ME })
    renderBooking()

    await waitFor(() => expect(field('name')).toHaveValue('Somchai Jaidee'))
    expect(field('phone')).toHaveValue('081-234-5678')
    expect(field('email')).toHaveValue('account@example.com')
    expect(api.getPortalMe).toHaveBeenCalledTimes(1)
  })

  it('uses the account name when the account is not linked to a patient record yet', async () => {
    signInAs('patient')
    api.getPortalMe.mockResolvedValue({ success: true, data: { user: ME.user, patient: null } })
    renderBooking()

    await waitFor(() => expect(field('name')).toHaveValue('Demo Patient'))
    expect(field('phone')).toHaveValue('')
    expect(field('email')).toHaveValue('account@example.com')
  })

  it('keeps what the patient typed before the profile arrived', async () => {
    signInAs('patient')
    let resolveMe
    api.getPortalMe.mockReturnValue(new Promise((resolve) => { resolveMe = resolve }))
    renderBooking()

    fireEvent.change(field('name'), { target: { value: 'Typed Name' } })
    await act(async () => {
      resolveMe({ success: true, data: ME })
    })

    await waitFor(() => expect(field('phone')).toHaveValue('081-234-5678'))
    expect(field('name')).toHaveValue('Typed Name')
  })

  it('leaves the form usable when the profile cannot be loaded', async () => {
    signInAs('patient')
    api.getPortalMe.mockRejectedValue({ status: 500, message: 'Server unavailable', details: [] })
    renderBooking()

    await waitFor(() => expect(api.getPortalMe).toHaveBeenCalled())
    expect(field('name')).toHaveValue('')
    expect(field('name')).toBeEnabled()
    expect(screen.queryByText('Server unavailable')).not.toBeInTheDocument()
  })
})
