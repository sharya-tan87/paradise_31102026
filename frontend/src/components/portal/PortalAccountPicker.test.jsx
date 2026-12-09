import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import en from '../../locales/en.json'
import * as api from '../../services/api'
import PatientEditForm from './PatientEditForm'
import PortalAccountValue from './PortalAccountValue'

vi.mock('../../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPatient: vi.fn(),
  getPatientAccounts: vi.fn(),
}))

const PATIENT = {
  hn: 'HN000123', title: 'Mr.', firstName: 'Somchai', lastName: 'Jaidee', dateOfBirth: '1990-05-01',
  gender: 'male', phone: '081-234-5678',
}

// GET /users?role=patient as staff and dentists now see it: these five fields and nothing else
const MINIMAL_ACCOUNTS = [
  { id: 'acc-1', username: 'somchai', firstName: 'Somchai', lastName: 'Jaidee', email: 'somchai@example.com' },
  { id: 'acc-2', username: 'nameless', firstName: null, lastName: null, email: 'nameless@example.com' },
]

describe('Portal account picker with the minimal account fields', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    api.getPatient.mockResolvedValue({ success: true, data: { ...PATIENT, userId: 'acc-1' } })
    api.getPatientAccounts.mockResolvedValue({ success: true, data: MINIMAL_ACCOUNTS })
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('lists every account and never shows the "unavailable" state', async () => {
    render(<PatientEditForm patient={PATIENT} onSubmit={() => {}} onCancel={() => {}} />)
    const select = screen.getByLabelText(en.patientForm.fields.portalAccount)

    await waitFor(() => expect(select).toHaveValue('acc-1'))
    expect(select).toBeEnabled()
    const options = within(select).getAllByRole('option').map((option) => option.textContent)
    expect(options).toEqual([
      en.patientForm.portal.notLinked,
      'Somchai Jaidee · somchai · somchai@example.com',
      'nameless · nameless@example.com',
    ])
    expect(screen.getByText(en.patientForm.portal.hint)).toBeInTheDocument()
    expect(screen.queryByText(en.patientForm.portal.loadFailed)).not.toBeInTheDocument()
  })

  it('shows the linked account in the patient view', async () => {
    render(<PortalAccountValue hn={PATIENT.hn} />)
    expect(await screen.findByText('Somchai Jaidee · somchai · somchai@example.com')).toBeInTheDocument()
    expect(screen.queryByText(en.viewPatient.notAvailable)).not.toBeInTheDocument()
  })
})
