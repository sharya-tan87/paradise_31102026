import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { getBookableTimeSlots } from '../config/business'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import { toLocalDateString } from '../utils/date'
import BookingPage from './BookingPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicServices: vi.fn(),
  submitAppointmentRequest: vi.fn(),
}))

const field = (id) => document.getElementById(id)

// jsdom's accessible-name computation drops the space before the screen-reader-only
// "(opens in a new tab)" text, so link names are matched with \s*.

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

/** Fills every field with a valid value, leaving the consent box as it is. */
const fillValidForm = async () => {
  await waitFor(() => expect(field('serviceType')).toBeEnabled())
  fireEvent.change(field('name'), { target: { value: 'Somchai Jaidee' } })
  fireEvent.change(field('phone'), { target: { value: '0812345678' } })
  fireEvent.change(field('email'), { target: { value: 'somchai@example.com' } })
  fireEvent.change(field('preferredDate'), { target: { value: nextOpenDate() } })
  fireEvent.change(field('preferredTime'), { target: { value: getBookableTimeSlots()[0] } })
  fireEvent.change(field('serviceType'), { target: { value: 'Other' } })
}

const CONSENT_ERROR_EN = 'Please tick this box to agree before sending your request'

describe('BookingPage privacy consent', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue({ services: [] })
    api.submitAppointmentRequest.mockResolvedValue({ requestId: 'REQ-1' })
    api.clearSession()
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders an unticked, labelled checkbox with a privacy policy link that opens in a new tab', async () => {
    renderBooking()
    await waitFor(() => expect(field('serviceType')).toBeEnabled())

    const consent = screen.getByRole('checkbox', { name: /I agree to the clinic collecting and using the information in this form/ })
    expect(consent).toBe(field('consent'))
    expect(consent).not.toBeChecked()
    expect(consent).toHaveAttribute('aria-invalid', 'false')
    expect(consent).not.toHaveAttribute('aria-describedby')

    const link = screen.getByRole('link', { name: /^Privacy Policy\s*\(opens in a new tab\)$/ })
    // The form is in English, so the policy link stays in English
    expect(link).toHaveAttribute('href', '/en/privacy')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')

    // Sits just above the submit button
    const submit = screen.getByRole('button', { name: 'Request Appointment' })
    expect(consent.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('blocks an otherwise valid request until the box is ticked, then sends it without a consent field', async () => {
    renderBooking()
    await fillValidForm()

    fireEvent.click(screen.getByRole('button', { name: 'Request Appointment' }))

    const error = await screen.findByText(CONSENT_ERROR_EN)
    expect(error).toHaveAttribute('role', 'alert')
    expect(error).toHaveAttribute('id', 'consent-error')
    expect(field('consent')).toHaveAttribute('aria-invalid', 'true')
    expect(field('consent')).toHaveAttribute('aria-describedby', 'consent-error')
    expect(field('consent')).toHaveFocus()
    expect(api.submitAppointmentRequest).not.toHaveBeenCalled()

    // Ticking the box clears the error straight away
    fireEvent.click(field('consent'))
    await waitFor(() => expect(screen.queryByText(CONSENT_ERROR_EN)).not.toBeInTheDocument())
    expect(field('consent')).toHaveAttribute('aria-invalid', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Request Appointment' }))
    await waitFor(() => expect(api.submitAppointmentRequest).toHaveBeenCalledTimes(1))
    const payload = api.submitAppointmentRequest.mock.calls[0][0]
    expect(payload).toEqual({
      name: 'Somchai Jaidee',
      phone: '0812345678',
      email: 'somchai@example.com',
      preferredDate: nextOpenDate(),
      preferredTime: getBookableTimeSlots()[0],
      serviceType: 'Other',
      notes: undefined,
    })
    expect(payload).not.toHaveProperty('consent')
  })

  it('toggles when the label text is clicked', async () => {
    renderBooking()
    await waitFor(() => expect(field('serviceType')).toBeEnabled())

    // Clicking the label text (not the link) toggles the box
    fireEvent.click(screen.getByText(/I agree to the clinic collecting/))
    expect(field('consent')).toBeChecked()
  })

  it('shows the consent label and error in Thai', async () => {
    await i18n.changeLanguage('th')
    renderBooking()
    await waitFor(() => expect(field('serviceType')).toBeEnabled())

    expect(screen.getByRole('link', { name: /^นโยบายความเป็นส่วนตัว\s*\(เปิดในแท็บใหม่\)$/ })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('checkbox', { name: /ยินยอมให้คลินิกเก็บรวบรวมและใช้ข้อมูลในแบบฟอร์มนี้/ })).toBe(field('consent'))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('booking.form.submit') }))
    expect(await screen.findByText('กรุณาทำเครื่องหมายในช่องนี้เพื่อยินยอมก่อนส่งคำขอนัดหมาย')).toBeInTheDocument()
  })
})
