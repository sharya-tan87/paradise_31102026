import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import * as api from '../services/api'
import ResetPasswordPage from './ResetPasswordPage'

vi.mock('../services/api', async (importOriginal) => ({ ...(await importOriginal()), resetPassword: vi.fn() }))

const renderPage = (search = '?token=abc123') => render(
  <MemoryRouter initialEntries={[`/reset-password${search}`]}>
    <ResetPasswordPage />
  </MemoryRouter>,
)

const field = (label) => screen.getByLabelText(new RegExp(`^${label}`))

const choosePassword = (password, confirm = password) => {
  fireEvent.change(field(en.resetPassword.password), { target: { value: password } })
  fireEvent.change(field(en.resetPassword.confirmPassword), { target: { value: confirm } })
  fireEvent.click(screen.getByRole('button', { name: en.resetPassword.submit }))
}

describe('ResetPasswordPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    api.clearSession()
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('explains a link without a token and offers a new one', () => {
    renderPage('')
    expect(screen.getByRole('heading', { level: 1, name: en.resetPassword.missingTitle })).toBeInTheDocument()
    expect(screen.getByText(en.resetPassword.missingBody)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.resetPassword.requestNew })).toHaveAttribute('href', '/forgot-password')
    expect(screen.queryByRole('button', { name: en.resetPassword.submit })).not.toBeInTheDocument()
  })

  it('checks the password rule and the confirmation locally', async () => {
    renderPage()
    choosePassword('short', 'other')
    expect(await screen.findByText(en.resetPassword.errors.passwordPolicy)).toBeInTheDocument()
    expect(screen.getByText(en.resetPassword.errors.passwordMismatch)).toBeInTheDocument()
    expect(api.resetPassword).not.toHaveBeenCalled()
  })

  it('switches to the "request a new link" state for an expired or used token', async () => {
    api.resetPassword.mockRejectedValue({
      status: 400, code: 'RESET_TOKEN_INVALID', message: en.errors.codes.RESET_TOKEN_INVALID, details: [],
    })
    renderPage()
    choosePassword('NewSmile2026')

    expect(await screen.findByRole('heading', { level: 1, name: en.resetPassword.invalidTitle })).toBeInTheDocument()
    expect(screen.getByText(en.errors.codes.RESET_TOKEN_INVALID)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.resetPassword.requestNew })).toHaveAttribute('href', '/forgot-password')
  })

  it('saves the new password and links to sign in', async () => {
    api.resetPassword.mockResolvedValue({ success: true })
    api.saveSession({ user: { id: 'u1', username: 'patient', role: 'patient' }, accessToken: 'a', refreshToken: 'r' })
    renderPage('?token=abc123')
    choosePassword('NewSmile2026')

    expect(await screen.findByRole('heading', { level: 1, name: en.resetPassword.doneTitle })).toBeInTheDocument()
    expect(api.resetPassword).toHaveBeenCalledWith('abc123', 'NewSmile2026')
    expect(screen.getByRole('link', { name: en.resetPassword.signIn })).toHaveAttribute('href', '/login')
    // The server ended every session, so the sign-in link must not bounce to a dashboard
    expect(api.getStoredUser()).toBeNull()
  })

  it('keeps a password-rule error from the server on the field', async () => {
    api.resetPassword.mockRejectedValue({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: en.errors.codes.VALIDATION_FAILED,
      details: [{ field: 'password', message: en.errors.codes.PASSWORD_POLICY }],
    })
    renderPage()
    choosePassword('NewSmile2026')

    expect(await screen.findByText(en.errors.codes.PASSWORD_POLICY)).toBeInTheDocument()
    expect(field(en.resetPassword.password)).toHaveAttribute('aria-invalid', 'true')
  })
})
