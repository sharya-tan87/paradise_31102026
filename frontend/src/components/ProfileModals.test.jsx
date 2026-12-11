import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import DentistProfileModal from './DentistProfileModal'
import StaffProfileModal from './StaffProfileModal'

vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  clearSession: vi.fn(),
  updateStoredUser: vi.fn(),
  updateUserProfile: vi.fn(),
  getDentistProfileByUserId: vi.fn(),
  upsertDentistProfile: vi.fn(),
  getServices: vi.fn(),
  getSpecializations: vi.fn(),
}))

beforeEach(() => i18n.changeLanguage('th'))
afterEach(() => vi.clearAllMocks())

describe('StaffProfileModal', () => {
  it('does not let the email be cleared (it used to be dropped silently)', async () => {
    render(
      <MemoryRouter>
        <StaffProfileModal isOpen onClose={vi.fn()} user={{ id: 'u1', username: 'owner', email: 'owner@clinic.test' }} />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText(i18n.t('staffProfile.email'), { exact: false }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('staffProfile.save') }))

    expect(await screen.findByText(i18n.t('staffProfile.error.emailRequired'))).toBeInTheDocument()
    expect(api.updateUserProfile).not.toHaveBeenCalled()
  })
})

describe('DentistProfileModal', () => {
  beforeEach(() => {
    api.getServices.mockResolvedValue([])
    api.getSpecializations.mockResolvedValue([])
    api.getDentistProfileByUserId.mockRejectedValue({ status: 404 })
  })

  it('blocks a working day that ends before it starts, in the UI language', async () => {
    render(<DentistProfileModal isOpen userId="d1" userName="dr.a" onClose={vi.fn()} />)
    const start = await screen.findByLabelText(i18n.t('dentistProfile.form.startTime'))
    fireEvent.change(start, { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(i18n.t('dentistProfile.form.endTime')), { target: { value: '09:00' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('dentistProfile.save') }))

    expect(await screen.findByText(i18n.t('dentistProfile.errors.hoursOrder'))).toBeInTheDocument()
    expect(api.upsertDentistProfile).not.toHaveBeenCalled()
  })

  it('saves valid hours', async () => {
    api.upsertDentistProfile.mockResolvedValue({ id: 'p1' })
    const onSaved = vi.fn()
    render(<DentistProfileModal isOpen userId="d1" userName="dr.a" onClose={vi.fn()} onSaved={onSaved} />)
    await screen.findByLabelText(i18n.t('dentistProfile.form.startTime'))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('dentistProfile.save') }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'p1' }))
    expect(screen.queryByText(i18n.t('dentistProfile.errors.hoursOrder'))).not.toBeInTheDocument()
  })
})
