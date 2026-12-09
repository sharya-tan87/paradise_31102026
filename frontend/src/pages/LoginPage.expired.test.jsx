import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { clearSession } from '../services/api'
import LoginPage from './LoginPage'

const renderLogin = (entry) => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes><Route path="/login" element={<LoginPage />} /></Routes>
  </MemoryRouter>,
)

describe('LoginPage session-expired notice', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    clearSession()
    sessionStorage.clear()
  })
  afterEach(() => sessionStorage.clear())

  it('shows the notice when navigation state says the session expired', () => {
    renderLogin({ pathname: '/login', state: { expired: true } })
    expect(screen.getByText(i18n.t('login.sessionExpired'))).toBeInTheDocument()
  })

  it('shows it when only the stored flag is present (the route guard redirected without state)', () => {
    sessionStorage.setItem('session-expired', '1')
    renderLogin('/login')
    expect(screen.getByText(i18n.t('login.sessionExpired'))).toBeInTheDocument()
  })

  it('does not show it on an ordinary visit', () => {
    renderLogin('/login')
    expect(screen.queryByText(i18n.t('login.sessionExpired'))).not.toBeInTheDocument()
  })
})
