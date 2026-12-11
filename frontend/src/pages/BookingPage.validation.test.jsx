import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import { toLocalDateString } from '../utils/date'
import BookingPage from './BookingPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicServices: vi.fn(),
  submitAppointmentRequest: vi.fn(),
}))

const field = (id) => document.getElementById(id)

/** The next date (at least 2 days out) that falls on the given weekday (0 = Sunday). */
const nextWeekday = (weekday) => {
  const date = new Date()
  date.setDate(date.getDate() + 2)
  while (date.getDay() !== weekday) date.setDate(date.getDate() + 1)
  return toLocalDateString(date)
}

const renderBooking = () => render(
  <MemoryRouter initialEntries={['/booking']}>
    <BookingPage />
  </MemoryRouter>,
)

describe('BookingPage validation', () => {
  beforeEach(() => {
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    api.clearSession()
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('keeps submit enabled and shows every missing field when an empty form is submitted', async () => {
    await i18n.changeLanguage('en')
    renderBooking()
    await waitFor(() => expect(field('serviceType')).toBeEnabled())

    const submit = screen.getByRole('button', { name: 'Request Appointment' })
    expect(submit).toBeEnabled()
    fireEvent.click(submit)

    // Text fields say "required"; the two dropdowns ask for a choice from the list
    await waitFor(() => expect(screen.getAllByText('This field is required')).toHaveLength(4))
    expect(screen.getByText('Please choose a time from the list')).toBeInTheDocument()
    expect(screen.getByText('Please choose a service from the list')).toBeInTheDocument()
    expect(screen.getByText('Please tick this box to agree before sending your request')).toBeInTheDocument()
    for (const id of ['name', 'phone', 'email', 'preferredDate', 'preferredTime', 'serviceType', 'consent']) {
      expect(field(id)).toHaveAttribute('aria-invalid', 'true')
    }
    expect(api.submitAppointmentRequest).not.toHaveBeenCalled()
  })

  it('explains a closed Monday and a bad phone number in Thai', async () => {
    await i18n.changeLanguage('th')
    renderBooking()

    fireEvent.change(field('phone'), { target: { value: '12345' } })
    fireEvent.blur(field('phone'))
    fireEvent.change(field('preferredDate'), { target: { value: nextWeekday(1) } })
    fireEvent.blur(field('preferredDate'))

    expect(await screen.findByText(i18n.t('booking.errors.dateClosed'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('booking.errors.phone'))).toBeInTheDocument()
    expect(i18n.t('booking.errors.dateClosed')).toMatch(/[฀-๿]/)
  })
})
