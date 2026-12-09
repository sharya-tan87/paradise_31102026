import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import ProtectedRoute from '../components/ProtectedRoute'
import LoginPage from './LoginPage'

// The real session store is used; only the network call is replaced.
vi.mock('../services/api', async (importOriginal) => ({ ...(await importOriginal()), login: vi.fn() }))

const session = (role) => ({
  accessToken: 'access',
  refreshToken: 'refresh',
  user: { id: `${role}-id`, username: role, role },
})

const guarded = (roles, text) => <ProtectedRoute allowedRoles={roles}>{text}</ProtectedRoute>

const renderApp = (initialEntry) => render(
  <MemoryRouter initialEntries={[initialEntry]}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element="access denied" />
      <Route path="/dashboard/manager" element={guarded(['manager'], 'manager home')} />
      <Route path="/dashboard/staff" element={guarded(['staff', 'dentist', 'manager', 'admin'], 'staff home')} />
      <Route path="/dashboard/analytics" element={guarded(['manager', 'admin'], 'analytics page')} />
    </Routes>
  </MemoryRouter>,
)

const signIn = (username) => {
  fireEvent.change(screen.getByLabelText(i18n.t('login.username')), { target: { value: username } })
  fireEvent.change(screen.getByLabelText(i18n.t('login.password')), { target: { value: 'password123' } })
  fireEvent.click(screen.getByRole('button', { name: i18n.t('login.submit') }))
}

describe('LoginPage redirect after sign-in', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    api.clearSession()
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('sends a manager to the manager dashboard', async () => {
    api.login.mockResolvedValue(session('manager'))
    renderApp('/login')
    signIn(' manager ')
    expect(await screen.findByText('manager home')).toBeInTheDocument()
    expect(api.login).toHaveBeenCalledWith('manager', 'password123')
  })

  it('returns a manager to the page that was open when the session expired', async () => {
    api.login.mockResolvedValue(session('manager'))
    renderApp({ pathname: '/login', state: { from: { pathname: '/dashboard/analytics' }, expired: true } })
    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('login.sessionExpired'))
    signIn('manager')
    expect(await screen.findByText('analytics page')).toBeInTheDocument()
  })

  it('sends the next user to their own dashboard when the remembered page is not theirs', async () => {
    // A manager's session expired on Analytics; a staff member signs in on the same computer.
    api.login.mockResolvedValue(session('staff'))
    renderApp({ pathname: '/login', state: { from: { pathname: '/dashboard/analytics' }, expired: true } })
    signIn('staff')
    expect(await screen.findByText('staff home')).toBeInTheDocument()
    expect(screen.queryByText('access denied')).not.toBeInTheDocument()
  })

  it('still denies a signed-in user who opens a page outside their role directly', () => {
    api.saveSession(session('staff'))
    renderApp('/dashboard/analytics')
    expect(screen.getByText('access denied')).toBeInTheDocument()
  })

  it('shows the translated message for wrong credentials and stays on the form', async () => {
    api.login.mockRejectedValue({ status: 401, message: 'Invalid username or password' })
    renderApp('/login')
    signIn('manager')
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('login.invalidCredentials'))
    expect(screen.getByLabelText(i18n.t('login.username'))).toBeInTheDocument()
  })
})
