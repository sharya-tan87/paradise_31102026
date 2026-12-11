import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import * as api from '../services/api'
import RegisterPage from './RegisterPage'

// The real session store is used; only the network call is replaced.
vi.mock('../services/api', async (importOriginal) => ({ ...(await importOriginal()), registerAccount: vi.fn() }))


// Sends a request through the real API layer (normalisation + localisation) with a canned failure
const actualApi = await vi.importActual('../services/api')
const originalAdapter = actualApi.default.defaults.adapter
const serverFails = (status, data) => {
  actualApi.default.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('Request failed'), {
    config, response: { status, data, headers: {}, config },
  }))
}
const restoreAdapter = () => { actualApi.default.defaults.adapter = originalAdapter }

const renderApp = (initialEntry = '/register') => render(
  <MemoryRouter initialEntries={[initialEntry]}>
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard/patient" element="patient home" />
      <Route path="/dashboard/staff" element="staff home" />
    </Routes>
  </MemoryRouter>,
)

// Labels carry a decorative " *" for required fields
const field = (label) => screen.getByLabelText(new RegExp(`^${label}`))

const fill = (values) => {
  const labels = {
    firstName: en.register.firstName,
    lastName: en.register.lastName,
    username: en.register.username,
    email: en.register.email,
    password: en.register.password,
    confirmPassword: en.register.confirmPassword,
  }
  Object.entries(values).forEach(([name, value]) => {
    fireEvent.change(field(labels[name]), { target: { value } })
  })
}

const VALID = {
  firstName: 'Somchai',
  lastName: 'Jaidee',
  username: 'somchai.j',
  email: 'somchai@example.com',
  password: 'Smile2026',
  confirmPassword: 'Smile2026',
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: en.register.submit }))

describe('RegisterPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    api.clearSession()
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('explains how the account gets linked and shows the password rule', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: en.register.title })).toBeInTheDocument()
    expect(screen.getByText(en.register.linkNote)).toBeInTheDocument()
    expect(field(en.register.password)).toHaveAccessibleDescription(en.register.passwordHint)
    expect(screen.getByRole('link', { name: en.register.signIn })).toHaveAttribute('href', '/login')
  })

  it('explains the asterisk on required fields', () => {
    renderApp()
    expect(screen.getByText(en.common.requiredNote)).toBeInTheDocument()
  })

  it('validates every field before calling the API', async () => {
    renderApp()
    submit()

    expect(await screen.findByText(en.register.errors.firstNameRequired)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.lastNameRequired)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.usernameRequired)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.emailRequired)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.passwordRequired)).toBeInTheDocument()

    fill({ ...VALID, username: 'a b', email: 'not-an-email', password: 'weakpass', confirmPassword: 'different' })
    submit()

    expect(await screen.findByText(en.register.errors.usernameInvalid)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.emailInvalid)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.passwordPolicy)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.passwordMismatch)).toBeInTheDocument()
    expect(field(en.register.password)).toHaveAttribute('aria-invalid', 'true')
    expect(api.registerAccount).not.toHaveBeenCalled()
  })

  it('shows a taken username on the username field', async () => {
    api.registerAccount.mockRejectedValue({
      status: 409,
      code: 'USERNAME_TAKEN',
      message: en.errors.codes.USERNAME_TAKEN,
      details: [{ field: 'username', message: 'Username already exists' }],
    })
    renderApp()
    fill(VALID)
    submit()

    expect(await screen.findByText(en.errors.codes.USERNAME_TAKEN)).toBeInTheDocument()
    expect(field(en.register.username)).toHaveAttribute('aria-invalid', 'true')
    expect(field(en.register.email)).toHaveAttribute('aria-invalid', 'false')
    // The message belongs to the field; no page-level banner repeats it
    expect(screen.queryByText(en.register.errors.submitTitle)).not.toBeInTheDocument()
  })

  it('maps a 409 with both username and email taken onto both fields (codes only, real API layer)', async () => {
    api.registerAccount.mockImplementation(actualApi.registerAccount)
    serverFails(409, {
      success: false,
      code: 'USERNAME_TAKEN',
      message: 'Username already exists',
      details: [{ field: 'username', code: 'USERNAME_TAKEN' }, { field: 'email', code: 'EMAIL_TAKEN' }],
    })
    try {
      renderApp()
      fill(VALID)
      submit()

      expect(await screen.findByText(en.errors.codes.EMAIL_TAKEN)).toBeInTheDocument()
      expect(screen.getByText(en.errors.codes.USERNAME_TAKEN)).toBeInTheDocument()
      expect(field(en.register.username)).toHaveAttribute('aria-invalid', 'true')
      expect(field(en.register.email)).toHaveAttribute('aria-invalid', 'true')
      expect(screen.queryByText(en.register.errors.submitTitle)).not.toBeInTheDocument()
    } finally {
      restoreAdapter()
    }
  })

  it('shows a rate limit as a page-level error', async () => {
    api.registerAccount.mockRejectedValue({
      status: 429, code: 'REGISTER_RATE_LIMITED', message: en.errors.codes.REGISTER_RATE_LIMITED, details: [],
    })
    renderApp()
    fill(VALID)
    submit()

    expect(await screen.findByText(en.errors.codes.REGISTER_RATE_LIMITED)).toBeInTheDocument()
    expect(screen.getByText(en.register.errors.submitTitle)).toBeInTheDocument()
  })

  it('saves the session like login and lands on the patient dashboard', async () => {
    api.registerAccount.mockResolvedValue({
      success: true,
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'u9', username: 'somchai.j', role: 'patient', firstName: 'Somchai', lastName: 'Jaidee' },
    })
    renderApp()
    fill({ ...VALID, username: '  somchai.j ', firstName: ' Somchai ' })
    submit()

    expect(await screen.findByText('patient home')).toBeInTheDocument()
    expect(api.registerAccount).toHaveBeenCalledWith({
      username: 'somchai.j',
      email: 'somchai@example.com',
      password: 'Smile2026',
      firstName: 'Somchai',
      lastName: 'Jaidee',
    })
    expect(api.getStoredUser()).toMatchObject({ id: 'u9', role: 'patient', accessToken: 'access', refreshToken: 'refresh' })
  })

  it('sends a signed-in user to their own dashboard', () => {
    api.saveSession({ user: { id: 's1', username: 'staff', role: 'staff' }, accessToken: 'a', refreshToken: 'r' })
    renderApp()
    expect(screen.getByText('staff home')).toBeInTheDocument()
  })

  it('waits for the API before leaving the page', async () => {
    let resolve
    api.registerAccount.mockReturnValue(new Promise((done) => { resolve = done }))
    renderApp()
    fill(VALID)
    submit()

    expect(await screen.findByRole('button', { name: en.register.submitting })).toBeDisabled()
    resolve({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', role: 'patient', username: 'x' } })
    await waitFor(() => expect(screen.getByText('patient home')).toBeInTheDocument())
  })
})
