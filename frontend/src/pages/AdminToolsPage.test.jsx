import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import * as api from '../services/api'
import AdminToolsPage from './AdminToolsPage'

// The row "More actions" menu is anchored with Floating UI, which observes element sizes (absent in jsdom).
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
// The real modal loads services and profiles; here it only needs to report a successful save.
vi.mock('../components/DentistProfileModal', () => ({
  default: ({ isOpen, onSaved, onClose }) =>
    isOpen ? (
      <button type="button" onClick={() => { onSaved?.({}); onClose() }}>save-dentist-profile</button>
    ) : null,
}))
vi.mock('../services/api', () => ({
  getAdminUsers: vi.fn(),
  createAdminUser: vi.fn(),
  updateAdminUser: vi.fn(),
  deactivateAdminUser: vi.fn(),
  activateAdminUser: vi.fn(),
  deleteAdminUser: vi.fn(),
  resetAdminUserPassword: vi.fn(),
  unlockAdminUser: vi.fn(),
  updateStoredUser: vi.fn(),
}))

const ME = { id: 'admin-1', username: 'owner', email: 'owner@clinic.test', role: 'admin', firstName: 'Own', lastName: 'Er', active: true }
const DENTIST = { id: 'dent-1', username: 'dr.a', email: 'a@clinic.test', role: 'dentist', firstName: 'A', lastName: 'B', active: true }

// Flows that open several dialogs in a row need more than the default per-test timeout on a busy machine.
const LONG_FLOW_TIMEOUT = 60000

// Desktop table and mobile cards both render in jsdom; scope queries to the table row.
const rowFor = (username) => screen.getAllByRole('row').find((row) => within(row).queryByText(username))
const moreButton = (username) => within(rowFor(username)).queryByRole('button', { name: `${i18n.t('adminTools.actions.more')}: ${username}` })

// Edit stays visible; every other action sits in the row's "More actions" menu (rendered in a portal).
const openMoreMenu = async (username) => {
  fireEvent.click(moreButton(username))
  return screen.findByRole('menu')
}
const closeMoreMenu = async () => {
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
}
const actionNames = async (username) => {
  const visible = within(rowFor(username)).getAllByRole('button')
    .filter((b) => b !== moreButton(username))
    .map((b) => b.getAttribute('aria-label'))
  if (!moreButton(username)) return visible
  const menu = await openMoreMenu(username)
  const items = within(menu).getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'))
  await closeMoreMenu()
  return [...visible, ...items]
}
const chooseMenuAction = async (username, name) => {
  const menu = await openMoreMenu(username)
  fireEvent.click(within(menu).getByRole('menuitem', { name }))
}
const expectNotice = (text) => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text))

describe('AdminToolsPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue({ ...ME, accessToken: 'tok' })
    api.getAdminUsers.mockResolvedValue([ME, DENTIST])
  })
  afterEach(() => vi.clearAllMocks())

  it('never offers reset, deactivate or delete on the admin\'s own account', async () => {
    render(<AdminToolsPage />)
    await screen.findAllByText('dr.a')

    const own = await actionNames('owner')
    expect(own).toContain(`${i18n.t('adminTools.actions.edit')}: owner`)
    ;['resetPassword', 'deactivate', 'delete'].forEach((action) => {
      expect(own).not.toContain(`${i18n.t(`adminTools.actions.${action}`)}: owner`)
    })

    const other = await actionNames('dr.a')
    ;['resetPassword', 'deactivate', 'delete'].forEach((action) => {
      expect(other).toContain(`${i18n.t(`adminTools.actions.${action}`)}: dr.a`)
    })
    // Delete is the last item of the menu
    expect(other.at(-1)).toBe(`${i18n.t('adminTools.actions.delete')}: dr.a`)
  })

  it('shows a visible error with retry when the user list fails to load', async () => {
    api.getAdminUsers.mockRejectedValueOnce({ status: 500, message: 'Failed to list users' })
    render(<AdminToolsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to list users')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('errorNotice.retry') }))
    expect(await screen.findAllByText('dr.a')).not.toHaveLength(0)
  })

  it('confirms a dentist-profile save with a success notice', async () => {
    render(<AdminToolsPage />)
    await screen.findAllByText('dr.a')

    await chooseMenuAction('dr.a', `${i18n.t('dentistProfile.editProfile')}: dr.a`)
    fireEvent.click(await screen.findByRole('button', { name: 'save-dentist-profile' }))

    await expectNotice(i18n.t('adminTools.messages.profileSaved', { username: 'dr.a' }))
  })

  it('updates the stored session after the admin edits their own name', async () => {
    api.updateAdminUser.mockResolvedValue({ ...ME, firstName: 'New' })
    render(<AdminToolsPage />)
    await screen.findAllByText('dr.a')

    fireEvent.click(within(rowFor('owner')).getByRole('button', { name: `${i18n.t('adminTools.actions.edit')}: owner` }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(i18n.t('adminTools.userForm.firstName')), { target: { value: 'New' } })
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.userForm.save') }))

    await waitFor(() => expect(api.updateAdminUser).toHaveBeenCalled())
    const [id, payload] = api.updateAdminUser.mock.calls[0]
    expect(id).toBe('admin-1')
    // Own account: the server rejects role and password changes, so they are never sent
    expect(payload).not.toHaveProperty('role')
    expect(payload).not.toHaveProperty('password')
    await waitFor(() => expect(api.updateStoredUser).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'New' })))
  })

  describe('as a manager', () => {
    const MANAGER = { id: 'mgr-1', username: 'boss', email: 'boss@clinic.test', role: 'manager', active: true }
    const STAFF = { id: 'staff-1', username: 'front.desk', email: 'fd@clinic.test', role: 'staff', firstName: 'Front', lastName: 'Desk', active: true }
    const LOCKED = { ...STAFF, id: 'staff-2', username: 'locked.out', email: 'lo@clinic.test', lockedUntil: new Date(Date.now() + 600000).toISOString() }
    const INACTIVE = { ...STAFF, id: 'staff-3', username: 'gone', email: 'gone@clinic.test', active: false }

    beforeEach(() => {
      useSession.mockReturnValue({ ...MANAGER, accessToken: 'tok' })
      api.getAdminUsers.mockResolvedValue([STAFF, LOCKED, INACTIVE])
    })

    const label = (action, username) => `${i18n.t(`adminTools.actions.${action}`)}: ${username}`

    it('offers only the roles a manager may assign, and never delete or unlock', async () => {
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')

      const roleFilter = screen.getByLabelText(i18n.t('adminTools.filters.role'))
      expect(within(roleFilter).getAllByRole('option').map((o) => o.value)).toEqual(['all', 'dentist', 'staff', 'patient'])

      expect(await actionNames('front.desk')).toEqual([label('edit', 'front.desk'), label('resetPassword', 'front.desk'), label('deactivate', 'front.desk')])
      expect(await actionNames('gone')).toContain(label('activate', 'gone'))
      expect(await actionNames('locked.out')).not.toContain(label('unlock', 'locked.out'))

      fireEvent.click(screen.getByRole('button', { name: i18n.t('adminTools.addUser') }))
      const dialog = await screen.findByRole('dialog')
      const roles = within(within(dialog).getByLabelText(`${i18n.t('adminTools.userForm.role')} *`)).getAllByRole('option').map((o) => o.value)
      expect(roles).toEqual(['dentist', 'staff', 'patient'])
    }, LONG_FLOW_TIMEOUT)

    it('shows which account is locked out of signing in', async () => {
      render(<AdminToolsPage />)
      await screen.findAllByText('locked.out')

      const lockText = i18n.t('adminTools.status.locked', { time: '' }).trim()
      expect(within(rowFor('locked.out')).getByText((text) => text.startsWith(lockText))).toBeInTheDocument()
      expect(within(rowFor('front.desk')).queryByText((text) => text.startsWith(lockText))).not.toBeInTheDocument()
    })

    it('creates a user with the payload the API expects and reloads the list', async () => {
      api.createAdminUser.mockResolvedValue({ id: 'new-1' })
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')

      fireEvent.click(screen.getByRole('button', { name: i18n.t('adminTools.addUser') }))
      const dialog = await screen.findByRole('dialog')
      const type = (labelText, value) => fireEvent.change(within(dialog).getByLabelText(labelText), { target: { value } })
      type(`${i18n.t('adminTools.userForm.username')} *`, ' QA-new ')
      type(`${i18n.t('adminTools.userForm.email')} *`, 'qa-new@example.com')
      type(`${i18n.t('adminTools.userForm.password')} *`, 'Passw0rdQA')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.userForm.create') }))

      await waitFor(() => expect(api.createAdminUser).toHaveBeenCalledWith({
        username: 'QA-new', email: 'qa-new@example.com', password: 'Passw0rdQA', role: 'staff', firstName: null, lastName: null,
      }))
      await expectNotice(i18n.t('adminTools.messages.created', { username: 'QA-new' }))
      await waitFor(() => expect(api.getAdminUsers).toHaveBeenCalledTimes(2))
    })

    it('keeps the form open and shows the server error when a save is refused', async () => {
      api.createAdminUser.mockRejectedValue({ status: 409, message: 'Username already exists', details: [] })
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')

      fireEvent.click(screen.getByRole('button', { name: i18n.t('adminTools.addUser') }))
      const dialog = await screen.findByRole('dialog')
      const type = (labelText, value) => fireEvent.change(within(dialog).getByLabelText(labelText), { target: { value } })
      type(`${i18n.t('adminTools.userForm.username')} *`, 'front.desk')
      type(`${i18n.t('adminTools.userForm.email')} *`, 'x@example.com')
      type(`${i18n.t('adminTools.userForm.password')} *`, 'Passw0rdQA')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.userForm.create') }))

      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Username already exists')
      expect(api.getAdminUsers).toHaveBeenCalledTimes(1)
    })

    it('masks the password again the next time the form opens after a save', async () => {
      api.createAdminUser.mockResolvedValue({ id: 'new-1' })
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')
      const passwordLabel = `${i18n.t('adminTools.userForm.password')} *`

      fireEvent.click(screen.getByRole('button', { name: i18n.t('adminTools.addUser') }))
      let dialog = await screen.findByRole('dialog')
      const type = (labelText, value) => fireEvent.change(within(dialog).getByLabelText(labelText), { target: { value } })
      type(`${i18n.t('adminTools.userForm.username')} *`, 'QA-new')
      type(`${i18n.t('adminTools.userForm.email')} *`, 'qa-new@example.com')
      type(passwordLabel, 'Passw0rdQA')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.userForm.showPassword') }))
      expect(within(dialog).getByLabelText(passwordLabel)).toHaveAttribute('type', 'text')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.userForm.create') }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      fireEvent.click(screen.getByRole('button', { name: i18n.t('adminTools.addUser') }))
      dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByLabelText(passwordLabel)).toHaveAttribute('type', 'password')
    }, LONG_FLOW_TIMEOUT)

    it('deactivates, activates and resets a password through the real endpoints', async () => {
      api.deactivateAdminUser.mockResolvedValue({})
      api.activateAdminUser.mockResolvedValue({})
      api.resetAdminUserPassword.mockResolvedValue({ temporaryPassword: 'Tmp-Pass-123' })
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')

      await chooseMenuAction('front.desk', label('deactivate', 'front.desk'))
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: i18n.t('adminTools.modal.deactivate') }))
      await waitFor(() => expect(api.deactivateAdminUser).toHaveBeenCalledWith('staff-1'))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      await screen.findAllByText('gone')
      await chooseMenuAction('gone', label('activate', 'gone'))
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: i18n.t('adminTools.modal.activate') }))
      await waitFor(() => expect(api.activateAdminUser).toHaveBeenCalledWith('staff-3'))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      await screen.findAllByText('locked.out')
      const loads = api.getAdminUsers.mock.calls.length
      await chooseMenuAction('locked.out', label('resetPassword', 'locked.out'))
      const dialog = await screen.findByRole('dialog')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.resetPassword.generate') }))
      expect(await within(dialog).findByText('Tmp-Pass-123')).toBeInTheDocument()
      expect(api.resetAdminUserPassword).toHaveBeenCalledWith('staff-2')
      // The reset lifted the lockout, so closing the dialog reloads the list
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.resetPassword.done') }))
      await waitFor(() => expect(api.getAdminUsers.mock.calls.length).toBe(loads + 1))
    }, LONG_FLOW_TIMEOUT)

    it('shows the server error inside the confirmation when an action is refused', async () => {
      api.deactivateAdminUser.mockRejectedValue({ status: 403, message: 'You are not allowed to deactivate this user', details: [] })
      render(<AdminToolsPage />)
      await screen.findAllByText('front.desk')

      await chooseMenuAction('front.desk', label('deactivate', 'front.desk'))
      const dialog = await screen.findByRole('dialog')
      fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('adminTools.modal.deactivate') }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('You are not allowed to deactivate this user')
    })

    it('shows the empty state when nothing matches', async () => {
      api.getAdminUsers.mockResolvedValue([])
      render(<AdminToolsPage />)
      expect(await screen.findByText(i18n.t('adminTools.table.noUsers'))).toBeInTheDocument()
    })
  })

  it('lets an admin lift a login lockout', async () => {
    const LOCKED = { ...DENTIST, id: 'dent-2', username: 'dr.locked', email: 'l@clinic.test', lockedUntil: new Date(Date.now() + 600000).toISOString() }
    api.getAdminUsers.mockResolvedValue([ME, DENTIST, LOCKED])
    api.unlockAdminUser.mockResolvedValue({ wasLocked: true })
    render(<AdminToolsPage />)
    await screen.findAllByText('dr.locked')

    const unlock = `${i18n.t('adminTools.actions.unlock')}: dr.locked`
    expect(await actionNames('dr.a')).not.toContain(`${i18n.t('adminTools.actions.unlock')}: dr.a`)
    await chooseMenuAction('dr.locked', unlock)
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: i18n.t('adminTools.modal.unlock') }))

    await waitFor(() => expect(api.unlockAdminUser).toHaveBeenCalledWith('dent-2'))
    await expectNotice(i18n.t('adminTools.messages.unlocked', { username: 'dr.locked' }))
  })
})
