import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import * as api from '../../services/api'
import PatientEditForm from './PatientEditForm'

vi.mock('../../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPatient: vi.fn(),
  getPatientAccounts: vi.fn(),
}))

const PATIENT = {
  hn: 'HN000123', title: 'Mr.', firstName: 'Somchai', lastName: 'Jaidee', dateOfBirth: '1990-05-01',
  gender: 'male', phone: '081-234-5678',
}

const ACCOUNTS = [
  { id: 'acc-1', username: 'patient', firstName: 'Demo', lastName: 'Patient', email: 'patient@example.com' },
  { id: 'acc-2', username: 'somchai', firstName: 'Somchai', lastName: 'Jaidee', email: 'somchai@example.com' },
]

const renderForm = (onSubmit) => render(
  <PatientEditForm patient={PATIENT} onSubmit={onSubmit} onCancel={() => {}} />,
)

const select = () => screen.getByLabelText(i18n.t('patientForm.fields.portalAccount'))
const save = () => fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

describe('PatientEditForm portal account link', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows the current link and sends userId only when staff change it', async () => {
    api.getPatient.mockResolvedValue({ success: true, data: { ...PATIENT, userId: 'acc-1' } })
    api.getPatientAccounts.mockResolvedValue({ success: true, data: ACCOUNTS })
    const onSubmit = vi.fn()
    renderForm(onSubmit)

    await waitFor(() => expect(select()).toHaveValue('acc-1'))
    expect(select()).toBeEnabled()

    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('userId')

    fireEvent.change(select(), { target: { value: 'acc-2' } })
    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2))
    expect(onSubmit.mock.calls[1][0]).toMatchObject({ firstName: 'Somchai', userId: 'acc-2' })

    fireEvent.change(select(), { target: { value: '' } })
    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(3))
    expect(onSubmit.mock.calls[2][0]).toMatchObject({ userId: null })
  })

  it('disables the select and never sends userId when the accounts cannot be loaded', async () => {
    api.getPatient.mockResolvedValue({ success: true, data: { ...PATIENT, userId: null } })
    api.getPatientAccounts.mockRejectedValue({ status: 403, message: 'Forbidden', details: [] })
    const onSubmit = vi.fn()
    renderForm(onSubmit)

    expect(await screen.findByText(i18n.t('patientForm.portal.loadFailed'))).toBeInTheDocument()
    expect(select()).toBeDisabled()

    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('userId')
  })
})
