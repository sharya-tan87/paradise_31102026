import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import en from '../../locales/en.json'
import th from '../../locales/th.json'
import * as api from '../../services/api'
import ChangePasswordAction from './ChangePasswordAction'

vi.mock('../../services/api', async (importOriginal) => ({ ...(await importOriginal()), updateUserProfile: vi.fn() }))


// Sends a request through the real API layer (normalisation + localisation) with a canned failure
const actualApi = await vi.importActual('../../services/api')
const originalAdapter = actualApi.default.defaults.adapter
const serverFails = (status, data) => {
  actualApi.default.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('Request failed'), {
    config, response: { status, data, headers: {}, config },
  }))
}
const restoreAdapter = () => { actualApi.default.defaults.adapter = originalAdapter }

const renderAction = () => render(
  <MemoryRouter initialEntries={['/dashboard/patient']}>
    <Routes>
      <Route path="/dashboard/patient" element={<ChangePasswordAction userId="u1" />} />
      <Route path="/login" element="login page" />
    </Routes>
  </MemoryRouter>,
)

const field = (dialog, label) => within(dialog).getByLabelText(label)

const openAndFill = (copy, { current = 'OldSmile1', next = 'NewSmile2026', confirm = next } = {}) => {
  fireEvent.click(screen.getByRole('button', { name: copy.changePassword.open }))
  const dialog = screen.getByRole('dialog', { name: copy.changePassword.title })
  fireEvent.change(field(dialog, copy.changePassword.current), { target: { value: current } })
  fireEvent.change(field(dialog, copy.changePassword.new), { target: { value: next } })
  fireEvent.change(field(dialog, copy.changePassword.confirm), { target: { value: confirm } })
  fireEvent.click(within(dialog).getByRole('button', { name: copy.changePassword.submit }))
  return dialog
}

describe('Patient portal change password', () => {
  beforeEach(async () => {
    // Signed-in pages are shown in Thai (the Header forces it)
    await i18n.changeLanguage('th')
    api.saveSession({ user: { id: 'u1', username: 'patient', role: 'patient' }, accessToken: 'a', refreshToken: 'r' })
  })
  afterEach(() => {
    api.clearSession()
    vi.clearAllMocks()
  })

  it('validates the new password before calling the API', async () => {
    renderAction()
    const dialog = openAndFill(th, { next: 'weak', confirm: 'other' })

    expect(await within(dialog).findByText(th.register.errors.passwordPolicy)).toBeInTheDocument()
    expect(within(dialog).getByText(th.register.errors.passwordMismatch)).toBeInTheDocument()
    expect(api.updateUserProfile).not.toHaveBeenCalled()
  })

  it('shows a wrong current password on that field', async () => {
    api.updateUserProfile.mockRejectedValue({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: th.errors.codes.VALIDATION_FAILED,
      details: [{ field: 'currentPassword', code: 'CURRENT_PASSWORD_INCORRECT', message: th.errors.codes.CURRENT_PASSWORD_INCORRECT }],
    })
    renderAction()
    const dialog = openAndFill(th, { current: 'WrongPass1' })

    expect(await within(dialog).findByText(th.errors.codes.CURRENT_PASSWORD_INCORRECT)).toBeInTheDocument()
    expect(field(dialog, th.changePassword.current)).toHaveAttribute('aria-invalid', 'true')
    expect(field(dialog, th.changePassword.current)).toHaveAccessibleDescription(th.errors.codes.CURRENT_PASSWORD_INCORRECT)
    expect(api.updateUserProfile).toHaveBeenCalledWith('u1', { currentPassword: 'WrongPass1', newPassword: 'NewSmile2026' })
    // Still signed in, dialog still open
    expect(api.getStoredUser()).not.toBeNull()
  })

  it('puts server detail codes on the right fields (real API layer)', async () => {
    api.updateUserProfile.mockImplementation(actualApi.updateUserProfile)
    serverFails(400, {
      success: false,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      details: [{ field: 'newPassword', code: 'PASSWORD_POLICY' }],
    })
    try {
      renderAction()
      const dialog = openAndFill(th)

      expect(await within(dialog).findByText(th.errors.codes.PASSWORD_POLICY)).toBeInTheDocument()
      expect(field(dialog, th.changePassword.new)).toHaveAttribute('aria-invalid', 'true')
      expect(field(dialog, th.changePassword.current)).toHaveAttribute('aria-invalid', 'false')

      serverFails(400, {
        success: false,
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        details: [{ field: 'currentPassword', code: 'CURRENT_PASSWORD_INCORRECT' }],
      })
      fireEvent.click(within(dialog).getByRole('button', { name: th.changePassword.submit }))
      expect(await within(dialog).findByText(th.errors.codes.CURRENT_PASSWORD_INCORRECT)).toBeInTheDocument()
      expect(field(dialog, th.changePassword.current)).toHaveAttribute('aria-invalid', 'true')
    } finally {
      restoreAdapter()
    }
  })

  it('confirms the change and sends the patient to sign in again', async () => {
    await i18n.changeLanguage('en')
    api.updateUserProfile.mockResolvedValue({ success: true })
    renderAction()
    openAndFill(en)

    expect(await screen.findByText(en.changePassword.done)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: en.staffProfile.signInAgain }))

    expect(await screen.findByText('login page')).toBeInTheDocument()
    expect(api.getStoredUser()).toBeNull()
  })

  it('cannot be dismissed while the change is being saved, so the sign-out notice is always seen', async () => {
    let finish
    api.updateUserProfile.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    renderAction()
    const dialog = openAndFill(th)

    await waitFor(() => expect(api.updateUserProfile).toHaveBeenCalled())
    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(within(dialog).getByRole('button', { name: th.modal.close }))
    expect(screen.getByRole('dialog', { name: th.changePassword.title })).toBeInTheDocument()

    await act(async () => finish({ success: true }))
    expect(await screen.findByText(th.changePassword.done)).toBeInTheDocument()
  })

  it('can be cancelled without calling the API', async () => {
    renderAction()
    fireEvent.click(screen.getByRole('button', { name: th.changePassword.open }))
    const dialog = screen.getByRole('dialog', { name: th.changePassword.title })
    fireEvent.click(within(dialog).getByRole('button', { name: th.common.cancel }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.updateUserProfile).not.toHaveBeenCalled()
  })
})
