import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import useSession from '../utils/useSession'
import { stubProcedures } from '../test/procedureFixtures'
import { resetClinicSettingsCache } from '../utils/useClinicSettings'
import TreatmentsPanel from './portal/TreatmentsPanel'
import ViewPatientModal from './ViewPatientModal'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', () => ({
  getClinicSettings: vi.fn(),
  getProcedures: vi.fn(),
  getTreatments: vi.fn(),
  getInvoices: vi.fn(),
  getPatient: vi.fn(() => Promise.resolve({})),
  getPatientAccounts: vi.fn(() => Promise.resolve([])),
  getStoredUser: vi.fn(() => ({ id: 'u1' })),
}))

// Stored numbers are Universal: 19 is the lower left first molar (FDI 36), 3 is FDI 16.
const TREATMENT = {
  id: 't1', treatmentDate: '2026-11-01', description: 'Filling', procedureCodes: ['D0120'], status: 'completed',
  dentistName: 'Dr. Smile', dentist: { firstName: 'Dr.', lastName: 'Smile' }, estimatedCost: '550.00',
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  resetClinicSettingsCache()
  stubProcedures(api)
  useSession.mockReturnValue({ id: 'u1', role: 'dentist' })
})
afterEach(() => vi.clearAllMocks())

describe('patient portal treatment history', () => {
  // The portal API sends tooth numbers as strings
  const resource = (toothNumbers) => ({
    data: { linked: true, procedures: [], treatments: [{ ...TREATMENT, toothNumbers }] }, loading: false, error: null, reload: vi.fn(),
  })

  it('shows FDI numbers, labelled, when the clinic uses FDI', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'fdi' })
    render(<TreatmentsPanel resource={resource(['19', '3'])} />)

    expect(await screen.findByText(/Teeth: 16, 36 \(FDI\)/)).toBeInTheDocument()
    expect(screen.queryByText(/\b19\b/)).not.toBeInTheDocument()
  })

  it('shows Universal numbers, labelled, when the clinic uses Universal', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'universal' })
    render(<TreatmentsPanel resource={resource(['19', '3'])} />)

    expect(await screen.findByText(/Teeth: 3, 19 \(Universal\)/)).toBeInTheDocument()
  })

  it('shows no tooth line for a treatment without teeth', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'fdi' })
    render(<TreatmentsPanel resource={resource([])} />)

    expect(await screen.findByText(/Dr\. Smile/)).toBeInTheDocument()
    expect(screen.queryByText(/Teeth:/)).not.toBeInTheDocument()
  })

  it('never shows a bare number while the setting is loading', () => {
    api.getClinicSettings.mockReturnValue(new Promise(() => {}))
    render(<TreatmentsPanel resource={resource(['19'])} />)

    expect(screen.getByText(/Teeth: …/)).toBeInTheDocument()
    expect(screen.queryByText(/19/)).not.toBeInTheDocument()
  })
})

describe('patient record (staff view)', () => {
  const PATIENT = { hn: 'HN-00001', firstName: 'Malee', lastName: 'Jaidee', gender: 'female', dateOfBirth: '1990-01-01', phone: '0812345678' }

  it.each([['fdi', /36 \(FDI\)/], ['universal', /19 \(Universal\)/]])('shows treatment teeth in %s with the system named', async (system, expected) => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: system })
    api.getTreatments.mockResolvedValue([{ ...TREATMENT, toothNumbers: [19] }])
    api.getInvoices.mockResolvedValue([])
    render(<ViewPatientModal isOpen onClose={() => {}} patient={PATIENT} />)

    const dialog = await screen.findByRole('dialog')
    const tab = within(dialog).getByRole('tab', { name: new RegExp(i18n.t('viewPatient.tabs.treatments')) })
    tab.click()
    expect(await within(dialog).findByText(expected)).toBeInTheDocument()
  })
})
