import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import AuthCard from './AuthCard'

const renderCard = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthCard title="Sign in">form</AuthCard>
    </MemoryRouter>,
  )

describe('AuthCard language toggle', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
  })

  afterEach(async () => {
    await i18n.changeLanguage('th')
  })

  it('offers the other language, named in its own script', () => {
    renderCard()
    const toggle = screen.getByRole('button', { name: i18n.t('header.switchToEnglish') })
    expect(toggle).toHaveTextContent('English')
    expect(toggle.querySelector('[lang="en"]')).not.toBeNull()
  })

  it('switches the page language in place and back', async () => {
    renderCard()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: i18n.t('header.switchToEnglish') }))
    })
    expect(i18n.language).toBe('en')
    expect(screen.getByRole('link', { name: 'Back to home' })).toBeInTheDocument()
    expect(localStorage.getItem('language')).toBe('en')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: i18n.t('header.switchToThai') }))
    })
    expect(i18n.language).toBe('th')
    expect(screen.getByRole('button', { name: i18n.t('header.switchToEnglish') })).toHaveTextContent('English')
  })
})
