import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import * as api from '../services/api'
import businessConfig, { getBookableTimeSlots } from '../config/business'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import { toLocalDateString } from '../utils/date'
import { INPUT, INPUT_INVALID } from '../components/ui/styles'
import BookingPage from './BookingPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicServices: vi.fn(),
  submitAppointmentRequest: vi.fn(),
}))

const field = (id) => document.getElementById(id)

/** The next Wednesday at least 2 days out (the clinic is open Tuesday to Sunday). */
const nextOpenDate = () => {
  const date = new Date()
  date.setDate(date.getDate() + 2)
  while (date.getDay() !== 3) date.setDate(date.getDate() + 1)
  return toLocalDateString(date)
}

const renderBooking = () => render(
  <MemoryRouter initialEntries={['/booking']}>
    <BookingPage />
  </MemoryRouter>,
)

describe('BookingPage help and required-field cues', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    api.clearSession()
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('offers the clinic phone and LINE as help', () => {
    renderBooking()
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: businessConfig.clinic.phone })).toHaveAttribute('href', businessConfig.clinic.phoneHref)
    expect(main.getByRole('link', { name: 'chat on LINE' })).toHaveAttribute('href', businessConfig.clinic.lineUrl)
  })

  it('explains the asterisk, marks required fields and explains the email', () => {
    renderBooking()
    expect(screen.getByText(en.booking.form.requiredLegend)).toBeInTheDocument()
    for (const id of ['name', 'phone', 'email', 'preferredDate', 'preferredTime', 'serviceType', 'consent']) {
      expect(field(id)).toHaveAttribute('aria-required', 'true')
    }
    expect(field('notes')).not.toHaveAttribute('aria-required')
    expect(field('email')).toHaveAccessibleDescription(en.booking.form.emailHint)
  })

  it('uses the shared input: readable placeholder and a brand-dark focus border and ring', async () => {
    renderBooking()
    // INPUT's contrast choices (placeholder body/75 = 4.98:1, focus brand-dark = 9.13:1 on white)
    expect(INPUT).toContain('placeholder:text-body/75')
    expect(INPUT).toMatch(/focus:border-brand-dark focus:ring-2 focus:ring-brand-dark/)
    for (const id of ['name', 'phone', 'email', 'preferredDate', 'preferredTime', 'serviceType', 'notes']) {
      expect(field(id).className).toContain(INPUT)
      expect(field(id).className).not.toContain(INPUT_INVALID)
    }
    fireEvent.click(screen.getByRole('button', { name: en.booking.form.submit }))
    await waitFor(() => expect(field('name')).toHaveAttribute('aria-invalid', 'true'))
    expect(field('name').className).toContain(INPUT_INVALID)
  })

  it('moves focus to the error message when sending fails', async () => {
    api.submitAppointmentRequest.mockRejectedValue(Object.assign(new Error('Server unavailable'), { details: [] }))
    renderBooking()
    await waitFor(() => expect(field('serviceType')).toBeEnabled())
    fireEvent.change(field('name'), { target: { value: 'Somchai Jaidee' } })
    fireEvent.change(field('phone'), { target: { value: '0812345678' } })
    fireEvent.change(field('email'), { target: { value: 'somchai@example.com' } })
    fireEvent.change(field('preferredDate'), { target: { value: nextOpenDate() } })
    fireEvent.change(field('preferredTime'), { target: { value: getBookableTimeSlots()[0] } })
    fireEvent.change(field('serviceType'), { target: { value: 'Other' } })
    fireEvent.click(field('consent'))
    fireEvent.click(screen.getByRole('button', { name: en.booking.form.submit }))

    const banner = await screen.findByText('Server unavailable')
    await waitFor(() => expect(document.activeElement).toBe(banner.closest('[role="alert"]')))
  })
})
