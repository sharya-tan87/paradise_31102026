import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { clearSession, saveSession } from '../services/api'
import ProtectedRoute from './ProtectedRoute'

const signIn = (role) => saveSession({ user: { id: `${role}-id`, username: role, role }, accessToken: 'a', refreshToken: 'r' })

const LoginProbe = () => {
  const { state } = useLocation()
  return <p>login page from {state?.from?.pathname}{state?.from?.search}</p>
}

const renderAt = (entry, roles = ['manager']) => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes>
      <Route path="/login" element={<LoginProbe />} />
      <Route path="/unauthorized" element="access denied" />
      <Route path="/dashboard/patient" element="patient home" />
      <Route path="/dashboard/staff" element="staff home" />
      <Route path="/secret" element={<ProtectedRoute allowedRoles={roles}>secret content</ProtectedRoute>} />
    </Routes>
  </MemoryRouter>,
)

describe('ProtectedRoute', () => {
  afterEach(() => clearSession())

  it('sends a visitor without a session to login, remembering the page and query string', () => {
    renderAt('/secret?tab=2')
    expect(screen.getByText('login page from /secret?tab=2')).toBeInTheDocument()
    expect(screen.queryByText('secret content')).not.toBeInTheDocument()
  })

  it('treats a stored user without an access token as signed out', () => {
    saveSession({ user: { id: 'x', username: 'x', role: 'manager' }, accessToken: '', refreshToken: 'r' })
    renderAt('/secret')
    expect(screen.queryByText('secret content')).not.toBeInTheDocument()
    expect(screen.getByText(/login page/)).toBeInTheDocument()
  })

  it('shows the page to an allowed role', () => {
    signIn('manager')
    renderAt('/secret')
    expect(screen.getByText('secret content')).toBeInTheDocument()
  })

  it('denies a role that is not listed, with no hierarchy (admin is not implicitly a manager)', () => {
    signIn('admin')
    renderAt('/secret')
    expect(screen.getByText('access denied')).toBeInTheDocument()
    expect(screen.queryByText('secret content')).not.toBeInTheDocument()
  })

  it('admits any signed-in user when no roles are listed', () => {
    signIn('patient')
    renderAt('/secret', [])
    expect(screen.getByText('secret content')).toBeInTheDocument()
  })

  it('sends a patient who was returned here after login to their own dashboard, not "access denied"', () => {
    signIn('patient')
    render(
      <MemoryRouter initialEntries={[{ pathname: '/secret', state: { restoredAfterLogin: true } }]}>
        <Routes>
          <Route path="/dashboard/patient" element="patient home" />
          <Route path="/unauthorized" element="access denied" />
          <Route path="/secret" element={<ProtectedRoute allowedRoles={['manager']}>secret content</ProtectedRoute>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('patient home')).toBeInTheDocument()
  })
})
