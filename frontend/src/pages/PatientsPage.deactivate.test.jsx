import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import PatientsPage from './PatientsPage'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../components/ViewPatientModal', () => ({ default: () => null }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  searchPatients: vi.fn(),
  createPatient: vi.fn(),
  updatePatient: vi.fn(),
  deletePatient: vi.fn(),
  getPatientDeactivationImpact: vi.fn(),
}))

const PATIENT = { hn: 'HN-00077', title: 'Ms.', firstName: 'มาลี', lastName: 'ใจดี', gender: 'female', dateOfBirth: '1990-01-01', phone: '0812345678' }

const openDeactivateDialog = async () => {
  render(<MemoryRouter><PatientsPage /></MemoryRouter>)
  const [button] = await screen.findAllByRole('button', {
    name: i18n.t('patientsPage.actions.deactivateLabel', { name: 'มาลี ใจดี' }),
  })
  fireEvent.click(button)
  return screen.findByRole('dialog')
}

beforeEach(async () => {
  await i18n.changeLanguage('th')
  api.searchPatients.mockResolvedValue({ data: [PATIENT], pagination: { total: 1, totalPages: 1 } })
})
afterEach(() => vi.clearAllMocks())

describe('PatientsPage deactivation', () => {
  it('warns how many upcoming appointments will be cancelled and that reactivating does not restore them', async () => {
    api.getPatientDeactivationImpact.mockResolvedValue({ success: true, data: { upcomingAppointments: 2 } })
    const dialog = await openDeactivateDialog()

    expect(api.getPatientDeactivationImpact).toHaveBeenCalledWith('HN-00077')
    expect(await within(dialog).findByText(i18n.t('patientsPage.modal.upcomingCount', { count: 2 }))).toBeInTheDocument()
    expect(dialog).toHaveTextContent(i18n.t('patientsPage.modal.noRestore'))
  })

  it('still warns (without a number) when the count cannot be loaded', async () => {
    api.getPatientDeactivationImpact.mockRejectedValue({ status: 500, message: 'boom' })
    const dialog = await openDeactivateDialog()
    await waitFor(() => expect(api.getPatientDeactivationImpact).toHaveBeenCalled())
    expect(dialog).toHaveTextContent(i18n.t('patientsPage.modal.upcomingUnknown'))
  })

  it('reports how many appointments were cancelled after deactivating', async () => {
    api.getPatientDeactivationImpact.mockResolvedValue({ success: true, data: { upcomingAppointments: 3 } })
    api.deletePatient.mockResolvedValue({ success: true, data: { cancelledAppointments: 3, cancelledRequests: 1 } })
    const dialog = await openDeactivateDialog()

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('patientsPage.modal.deactivate') }))

    const expected = i18n.t('patientsPage.deactivated.withCancellations', { name: 'มาลี ใจดี', hn: 'HN-00077', count: 3 })
    expect(expected).toContain('3 รายการ')
    expect(await screen.findByText(expected)).toBeInTheDocument()
    expect(api.deletePatient).toHaveBeenCalledWith('HN-00077')
  })

  it('says nothing needed cancelling when the patient had no upcoming appointments', async () => {
    i18n.changeLanguage('en')
    api.getPatientDeactivationImpact.mockResolvedValue({ success: true, data: { upcomingAppointments: 0 } })
    api.deletePatient.mockResolvedValue({ success: true, data: { cancelledAppointments: 0, cancelledRequests: 0 } })
    const dialog = await openDeactivateDialog()
    expect(await within(dialog).findByText('This patient has no upcoming appointments.')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('patientsPage.modal.deactivate') }))
    expect(await screen.findByText('Deactivated มาลี ใจดี (HN-00077). There were no upcoming appointments to cancel.')).toBeInTheDocument()
  })
})
