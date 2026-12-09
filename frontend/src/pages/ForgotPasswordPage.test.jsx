import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import th from '../locales/th.json'
import * as api from '../services/api'
import businessConfig from '../config/business'
import ForgotPasswordPage from './ForgotPasswordPage'

vi.mock('../services/api', async (importOriginal) => ({ ...(await importOriginal()), requestPasswordReset: vi.fn() }))


// Sends a request through the real API layer (normalisation + localisation) with a canned failure
const actualApi = await vi.importActual('../services/api')
const originalAdapter = actualApi.default.defaults.adapter
const serverFails = (status, data) => {
  actualApi.default.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('Request failed'), {
    config, response: { status, data, headers: {}, config },
  }))
}
const restoreAdapter = () => { actualApi.default.defaults.adapter = originalAdapter }

const renderPage = () => render(
  <MemoryRouter initialEntries={['/forgot-password']}>
    <ForgotPasswordPage />
  </MemoryRouter>,
)

const emailField = (label = en.forgotPassword.email) => screen.getByLabelText(new RegExp(`^${label}`))

describe('ForgotPasswordPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('offers the clinic phone for patients without email', () => {
    renderPage()
    expect(screen.getByText(en.forgotPassword.noEmail, { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.forgotPassword.call.replace('{{phone}}', businessConfig.clinic.phone) }))
      .toHaveAttribute('href', businessConfig.clinic.phoneHref)
  })

  it('requires a valid email address', async () => {
    renderPage()
    fireEvent.change(emailField(), { target: { value: 'nope' } })
    fireEvent.click(screen.getByRole('button', { name: en.forgotPassword.submit }))

    expect(await screen.findByText(en.forgotPassword.errors.emailInvalid)).toBeInTheDocument()
    expect(api.requestPasswordReset).not.toHaveBeenCalled()
  })

  it('shows a server-side email validation error on the field (real API layer)', async () => {
    api.requestPasswordReset.mockImplementation(actualApi.requestPasswordReset)
    serverFails(400, {
      success: false,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      details: [{ field: 'email', code: 'FIELD_INVALID_EMAIL' }],
    })
    try {
      renderPage()
      fireEvent.change(emailField(), { target: { value: 'someone@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: en.forgotPassword.submit }))

      expect(await screen.findByText(en.errors.codes.FIELD_INVALID_EMAIL)).toBeInTheDocument()
      expect(emailField()).toHaveAttribute('aria-invalid', 'true')
      expect(screen.queryByText(en.forgotPassword.sentBody)).not.toBeInTheDocument()
    } finally {
      restoreAdapter()
    }
  })

  it('shows the same neutral confirmation whatever the account situation', async () => {
    api.requestPasswordReset.mockResolvedValue({ success: true })
    renderPage()
    fireEvent.change(emailField(), { target: { value: ' someone@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: en.forgotPassword.submit }))

    expect(await screen.findByRole('heading', { level: 1, name: en.forgotPassword.sentTitle })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(en.forgotPassword.sentBody)
    expect(api.requestPasswordReset).toHaveBeenCalledWith('someone@example.com')
    // The phone fallback stays available after sending
    expect(screen.getByRole('link', { name: en.forgotPassword.call.replace('{{phone}}', businessConfig.clinic.phone) })).toBeInTheDocument()

    // "Use a different email" starts over with an empty form
    fireEvent.click(screen.getByRole('button', { name: en.forgotPassword.tryAnother }))
    expect(emailField()).toHaveValue('')
  })

  it('shows the rate limit message in Thai', async () => {
    await i18n.changeLanguage('th')
    api.requestPasswordReset.mockRejectedValue({
      status: 429, code: 'PASSWORD_RESET_RATE_LIMITED', message: th.errors.codes.PASSWORD_RESET_RATE_LIMITED, details: [],
    })
    renderPage()
    fireEvent.change(emailField(th.forgotPassword.email), { target: { value: 'someone@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: th.forgotPassword.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(th.errors.codes.PASSWORD_RESET_RATE_LIMITED)
    expect(screen.queryByText(th.forgotPassword.sentBody)).not.toBeInTheDocument()
  })
})
