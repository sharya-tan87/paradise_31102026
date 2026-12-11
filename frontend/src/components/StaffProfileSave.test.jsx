import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import useSession from '../utils/useSession'
import StaffProfileModal from './StaffProfileModal'
import StaffDashboard from '../pages/StaffDashboard'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('./DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  clearSession: vi.fn(),
  updateStoredUser: vi.fn(),
  updateUserProfile: vi.fn(),
  getCalendarAppointments: vi.fn(),
  getPublicServices: vi.fn(),
}))

const USER = { id: 'u1', username: 'frontdesk', email: 'desk@clinic.test', role: 'staff', accessToken: 'tok' }

beforeEach(async () => {
  await i18n.changeLanguage('th')
  useSession.mockReturnValue(USER)
  api.getCalendarAppointments.mockResolvedValue({ success: true, data: [] })
  api.getPublicServices.mockResolvedValue([])
})
afterEach(() => vi.clearAllMocks())

const p = (key) => i18n.t(`staffProfile.${key}`)

describe('Saving your own profile', () => {
  it('confirms a save without a password change on the dashboard, in Thai, and returns focus', async () => {
    api.updateUserProfile.mockResolvedValue({ username: 'frontdesk2', email: USER.email })
    render(<MemoryRouter><StaffDashboard /></MemoryRouter>)

    const edit = screen.getByRole('button', { name: i18n.t('staffDashboard.editProfile') })
    edit.focus()
    fireEvent.click(edit)
    fireEvent.change(await screen.findByLabelText(p('username'), { exact: false }), { target: { value: 'frontdesk2' } })
    fireEvent.click(screen.getByRole('button', { name: p('save') }))

    expect(await screen.findByText('บันทึกโปรไฟล์เรียบร้อยแล้ว')).toBeInTheDocument()
    expect(screen.getByText('บันทึกโปรไฟล์เรียบร้อยแล้ว').closest('[role="status"]')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.updateStoredUser).toHaveBeenCalledWith(expect.objectContaining({ username: 'frontdesk2' }))
    await waitFor(() => expect(edit).toHaveFocus())
  }, 60000) // renders the whole dashboard; slow on a loaded machine

  it('does not report success when the save fails', async () => {
    api.updateUserProfile.mockRejectedValue({ status: 409, message: 'Username already taken' })
    const onSaved = vi.fn()
    render(<MemoryRouter><StaffProfileModal isOpen onClose={vi.fn()} onSaved={onSaved} user={USER} /></MemoryRouter>)

    fireEvent.click(screen.getByRole('button', { name: p('save') }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Username already taken')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('leaves a password change to its own sign-in-again message', async () => {
    api.updateUserProfile.mockResolvedValue({})
    const onSaved = vi.fn()
    render(<MemoryRouter><StaffProfileModal isOpen onClose={vi.fn()} onSaved={onSaved} user={USER} /></MemoryRouter>)

    fireEvent.change(screen.getByLabelText(p('currentPassword')), { target: { value: 'OldPass123' } })
    fireEvent.change(screen.getByLabelText(p('newPassword')), { target: { value: 'NewPass123' } })
    fireEvent.change(screen.getByLabelText(p('confirmPassword')), { target: { value: 'NewPass123' } })
    fireEvent.click(screen.getByRole('button', { name: p('save') }))

    expect(await screen.findByText(p('passwordChanged'))).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('associates hints and errors with their fields', async () => {
    render(<MemoryRouter><StaffProfileModal isOpen onClose={vi.fn()} user={USER} /></MemoryRouter>)

    const newPassword = screen.getByLabelText(p('newPassword'))
    const policy = screen.getByText(p('passwordPolicy'))
    expect(newPassword.getAttribute('aria-describedby')).toContain(policy.id)

    fireEvent.change(newPassword, { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: p('save') }))
    const error = await screen.findByText(p('error.passwordPolicy'))
    expect(newPassword.getAttribute('aria-describedby').split(' ')).toEqual(expect.arrayContaining([error.id, policy.id]))

    const photo = screen.getByLabelText(i18n.t('profilePhoto.change'))
    expect(photo.getAttribute('aria-describedby')).toContain(screen.getByText(i18n.t('profilePhoto.hint')).id)
  })
})
