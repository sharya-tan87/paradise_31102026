import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import * as api from '../services/api'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import BookingSuccessPage from './BookingSuccessPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicServices: vi.fn(),
}))

const CONFIRMATION = {
  requestId: 'REQ-2026-00042',
  name: 'Somchai Jaidee',
  date: '2026-12-15',
  time: '10:30',
  service: 'General Checkup',
}

const renderAt = (state) => render(
  <MemoryRouter initialEntries={[{ pathname: '/booking/success', state }]}>
    <Routes>
      <Route path="/en?/booking/success" element={<BookingSuccessPage />} />
      <Route path="/en?/booking" element="booking form" />
    </Routes>
  </MemoryRouter>,
)

describe('BookingSuccessPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    resetBookableServicesCache()
    api.getPublicServices.mockResolvedValue([])
    api.clearSession()
    window.sessionStorage.clear()
  })

  afterEach(() => {
    api.clearSession()
    window.sessionStorage.clear()
    vi.clearAllMocks()
  })

  it('shows the reference with a hint to keep it', () => {
    renderAt(CONFIRMATION)
    expect(screen.getByRole('heading', { level: 1, name: en.booking.successPage.title })).toBeInTheDocument()
    expect(screen.getByText(CONFIRMATION.requestId)).toBeInTheDocument()
    expect(screen.getByText(en.booking.successPage.keepReference)).toBeInTheDocument()
  })

  it('keeps the confirmation after a reload without router state', () => {
    const { unmount } = renderAt(CONFIRMATION)
    unmount()
    renderAt(undefined)
    expect(screen.getByText(CONFIRMATION.requestId)).toBeInTheDocument()
    expect(screen.getByText(CONFIRMATION.name)).toBeInTheDocument()
  })

  it('announces a request that just arrived as received', () => {
    renderAt(CONFIRMATION)
    expect(screen.getByRole('heading', { level: 1, name: en.booking.successPage.title })).toBeInTheDocument()
  })

  it('shows an old confirmation as "your last request", not as a new one', () => {
    const { unmount } = renderAt(CONFIRMATION)
    unmount()

    // Reopened two hours later in the same tab (bookmark, tab left open): only the stored copy is there
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000)
    try {
      renderAt(undefined)
      expect(screen.getByRole('heading', { level: 1, name: en.booking.successPage.lastRequestTitle })).toBeInTheDocument()
      expect(screen.getByText(CONFIRMATION.requestId)).toBeInTheDocument()
    } finally {
      now.mockRestore()
    }
  })

  it('keeps the first arrival time when a reload brings the same router state back', () => {
    window.sessionStorage.setItem('pdcms.lastBookingRequest', JSON.stringify({ ...CONFIRMATION, submittedAt: Date.now() - 2 * 60 * 60 * 1000 }))
    renderAt(CONFIRMATION)
    expect(screen.getByRole('heading', { level: 1, name: en.booking.successPage.lastRequestTitle })).toBeInTheDocument()
  })

  it('treats a stored copy without a time as old', () => {
    window.sessionStorage.setItem('pdcms.lastBookingRequest', JSON.stringify(CONFIRMATION))
    renderAt(undefined)
    expect(screen.getByRole('heading', { level: 1, name: en.booking.successPage.lastRequestTitle })).toBeInTheDocument()
  })

  it('sends a visitor with nothing to confirm back to the booking form', () => {
    renderAt(undefined)
    expect(screen.getByText('booking form')).toBeInTheDocument()
  })

  it('copies the reference and announces it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderAt(CONFIRMATION)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: en.booking.successPage.copyReference }))
    })
    expect(writeText).toHaveBeenCalledWith(CONFIRMATION.requestId)
    expect(screen.getByText(en.booking.successPage.copied)).toBeInTheDocument()
  })

  it('links home for a visitor and back to the account for a signed-in patient', () => {
    const { unmount } = renderAt(CONFIRMATION)
    expect(screen.getByRole('link', { name: en.booking.successPage.returnHome })).toHaveAttribute('href', '/en')
    expect(screen.queryByRole('link', { name: en.booking.successPage.backToAccount })).not.toBeInTheDocument()
    unmount()

    api.saveSession({ accessToken: 'access', refreshToken: 'refresh', user: { id: 'p1', username: 'patient', role: 'patient' } })
    renderAt(CONFIRMATION)
    expect(screen.getByRole('link', { name: en.booking.successPage.backToAccount })).toHaveAttribute('href', '/dashboard/patient')
  })
})
