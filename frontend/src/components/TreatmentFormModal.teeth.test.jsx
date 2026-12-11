import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { stubProcedures } from '../test/procedureFixtures'
import { resetClinicSettingsCache } from '../utils/useClinicSettings'
import TreatmentFormModal from './TreatmentFormModal'

vi.mock('../services/api', () => ({
  getDentists: vi.fn(),
  getProcedures: vi.fn(),
  getClinicSettings: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 'd1' })),
}))

const PATIENT = { hn: 'HN-00001', firstName: 'Malee', lastName: 'Jaidee' }
const tooth = (number, system) => i18n.t('toothNumbering.tooth', { number, system })
const quadrantNumbers = (dialog, id) => within(within(dialog).getByRole('group', { name: i18n.t(`toothNumbering.picker.quadrants.${id}`) }))
  .getAllByRole('button').map((button) => button.textContent)

const openForm = async (system, props = {}) => {
  api.getClinicSettings.mockResolvedValue({ toothNumbering: system })
  const onSubmit = vi.fn().mockResolvedValue()
  render(<TreatmentFormModal isOpen onClose={() => {}} onSubmit={onSubmit} patient={PATIENT} {...props} />)
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByText(i18n.t('toothNumbering.picker.system', { system: i18n.t(`toothNumbering.name.${system}`) }))
  return { dialog, onSubmit }
}

const save = async (dialog) => {
  fireEvent.click(await within(dialog).findByLabelText(/D0120/))
  fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('treatmentForm.save') }))
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  resetClinicSettingsCache()
  stubProcedures(api)
})
afterEach(() => vi.clearAllMocks())

describe('tooth picker in FDI mode', () => {
  it('lays the teeth out in four quadrants in mouth order and names the system', async () => {
    const { dialog } = await openForm('fdi')

    expect(quadrantNumbers(dialog, 'upperRight')).toEqual(['18', '17', '16', '15', '14', '13', '12', '11'])
    expect(quadrantNumbers(dialog, 'upperLeft')).toEqual(['21', '22', '23', '24', '25', '26', '27', '28'])
    expect(quadrantNumbers(dialog, 'lowerRight')).toEqual(['48', '47', '46', '45', '44', '43', '42', '41'])
    expect(quadrantNumbers(dialog, 'lowerLeft')).toEqual(['31', '32', '33', '34', '35', '36', '37', '38'])
    // aria-labels use the number on screen and its system; no Universal label leaks through
    expect(within(dialog).getByRole('button', { name: tooth(36, 'FDI') })).toHaveTextContent('36')
    expect(within(dialog).queryByRole('button', { name: /Universal/ })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: tooth(19, 'FDI') })).not.toBeInTheDocument()
  })

  it('submits Universal 19 when FDI 36 is picked', async () => {
    const { dialog, onSubmit } = await openForm('fdi')

    const button = within(dialog).getByRole('button', { name: tooth(36, 'FDI') })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText(i18n.t('toothNumbering.picker.selected', { teeth: '36 (FDI)' }))).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: tooth(11, 'FDI') }))
    await save(dialog)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].toothNumbers).toEqual([8, 19])
  })

  it('shows a stored Universal 19 as FDI 36 selected, and keeps it on save', async () => {
    const initialData = { id: 't1', treatmentDate: '2026-12-01', status: 'planned', procedureCodes: ['D0120'], toothNumbers: [19], estimatedCost: '550.00' }
    const { dialog, onSubmit } = await openForm('fdi', { initialData })

    expect(within(dialog).getByRole('button', { name: tooth(36, 'FDI') })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getAllByRole('button', { pressed: true })).toHaveLength(1)

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('treatmentForm.save') }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].toothNumbers).toEqual([19])
  })
})

describe('tooth picker in Universal mode', () => {
  it('lays the teeth out upper 1–16 over lower 32–17 and names the system', async () => {
    const { dialog } = await openForm('universal')

    expect([...quadrantNumbers(dialog, 'upperRight'), ...quadrantNumbers(dialog, 'upperLeft')])
      .toEqual(Array.from({ length: 16 }, (_, index) => String(index + 1)))
    expect([...quadrantNumbers(dialog, 'lowerRight'), ...quadrantNumbers(dialog, 'lowerLeft')])
      .toEqual(Array.from({ length: 16 }, (_, index) => String(32 - index)))
    expect(within(dialog).getByRole('button', { name: tooth(19, 'Universal') })).toHaveTextContent('19')
    expect(within(dialog).queryByRole('button', { name: /FDI/ })).not.toBeInTheDocument()
  })

  it('submits the number that was picked', async () => {
    const { dialog, onSubmit } = await openForm('universal')

    fireEvent.click(within(dialog).getByRole('button', { name: tooth(19, 'Universal') }))
    fireEvent.click(within(dialog).getByRole('button', { name: tooth(3, 'Universal') }))
    await save(dialog)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].toothNumbers).toEqual([3, 19])
  })
})

describe('tooth picker before the setting is known', () => {
  it('offers no tooth buttons while the setting is loading', async () => {
    api.getClinicSettings.mockReturnValue(new Promise(() => {}))
    render(<TreatmentFormModal isOpen onClose={() => {}} onSubmit={vi.fn()} patient={PATIENT} />)
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getByText(i18n.t('toothNumbering.picker.loading'))).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Tooth \d+/ })).not.toBeInTheDocument()
  })

  it('falls back to Universal, labelled as such, when the setting cannot be loaded', async () => {
    api.getClinicSettings.mockRejectedValue(new Error('offline'))
    render(<TreatmentFormModal isOpen onClose={() => {}} onSubmit={vi.fn()} patient={PATIENT} />)
    const dialog = await screen.findByRole('dialog')

    expect(await within(dialog).findByRole('button', { name: tooth(19, 'Universal') })).toHaveTextContent('19')
  })
})
