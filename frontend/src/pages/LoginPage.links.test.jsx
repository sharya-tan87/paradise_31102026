import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import en from '../locales/en.json'
import th from '../locales/th.json'
import * as api from '../services/api'
import LoginPage from './LoginPage'

const renderLogin = () => render(
  <MemoryRouter initialEntries={['/login']}>
    <LoginPage />
  </MemoryRouter>,
)

describe('LoginPage account links', () => {
  beforeEach(() => {
    api.clearSession()
  })
  afterEach(() => {
    api.clearSession()
  })

  it('links to password recovery and sign-up', async () => {
    await i18n.changeLanguage('en')
    renderLogin()
    expect(screen.getByRole('link', { name: en.login.forgotPassword })).toHaveAttribute('href', '/forgot-password')
    expect(screen.getByRole('link', { name: en.login.createAccount })).toHaveAttribute('href', '/register')
  })

  it('has the links in Thai too', async () => {
    await i18n.changeLanguage('th')
    renderLogin()
    expect(screen.getByRole('link', { name: th.login.forgotPassword })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: th.login.createAccount })).toBeInTheDocument()
  })
})
