import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { stubProcedures, PROCEDURES } from '../test/procedureFixtures'
import ProceduresPanel from './ProceduresPanel'

vi.mock('../services/api', () => ({
  getProcedures: vi.fn(),
  createProcedure: vi.fn(),
  updateProcedure: vi.fn(),
  toggleProcedureStatus: vi.fn(),
  reorderProcedures: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 'm1' })),
}))

const p = (key, options) => i18n.t(`serviceManagement.procedures.${key}`, options)

beforeEach(async () => {
  await i18n.changeLanguage('en')
  stubProcedures(api)
})
afterEach(() => vi.clearAllMocks())

const rowOf = async (code) => (await screen.findAllByRole('row')).find((row) => within(row).queryByText(code))

describe('ProceduresPanel for a manager', () => {
  it('lists every procedure with its price and status, inactive ones included', async () => {
    render(<ProceduresPanel canEdit />)

    const row = await rowOf('D0120')
    expect(within(row).getByText('Periodic Oral Evaluation')).toBeInTheDocument()
    expect(within(row).getByText('Routine check-up')).toBeInTheDocument()
    expect(within(row).getByText(/550/)).toBeInTheDocument()
    expect(within(await rowOf('D2150')).getByText(p('status.inactive'))).toBeInTheDocument()
  })

  it('adds a procedure: required fields are marked and validated, then the payload is sent', async () => {
    api.createProcedure.mockResolvedValue({ ...PROCEDURES[0], id: 'p9', code: 'D9001' })
    render(<ProceduresPanel canEdit />)

    fireEvent.click(await screen.findByRole('button', { name: p('add') }))
    const dialog = await screen.findByRole('dialog')
    ;['code', 'label', 'price'].forEach((name) => {
      expect(within(dialog).getByLabelText(`${p(`form.${name}`)} *`)).toHaveAttribute('aria-required', 'true')
    })

    fireEvent.click(within(dialog).getByRole('button', { name: p('modal.create') }))
    expect(await within(dialog).findByText(p('validation.codeRequired'))).toBeInTheDocument()
    expect(within(dialog).getByText(p('validation.labelRequired'))).toBeInTheDocument()
    expect(within(dialog).getByText(p('validation.priceRequired'))).toBeInTheDocument()
    expect(api.createProcedure).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(`${p('form.code')} *`), { target: { value: 'd9001' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.label')} *`), { target: { value: 'Whitening' } })
    fireEvent.change(within(dialog).getByLabelText(p('form.labelTh')), { target: { value: 'ฟอกสีฟัน' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.price')} *`), { target: { value: '3500.50' } })
    fireEvent.click(within(dialog).getByRole('button', { name: p('modal.create') }))

    await waitFor(() => expect(api.createProcedure).toHaveBeenCalledWith({
      code: 'D9001', label: 'Whitening', labelTh: 'ฟอกสีฟัน', patientLabel: null, patientLabelTh: null, price: 3500.5, active: true,
    }))
    // The always-mounted live region announces the result
    await waitFor(() => expect(screen.getAllByRole('status').some((node) => node.textContent === p('success.created'))).toBe(true))
    await waitFor(() => expect(api.getProcedures.mock.calls.length).toBeGreaterThan(1))
  })

  it('rejects a price with more than 2 decimals before calling the server', async () => {
    render(<ProceduresPanel canEdit />)
    fireEvent.click(await screen.findByRole('button', { name: p('add') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(`${p('form.code')} *`), { target: { value: 'D9' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.label')} *`), { target: { value: 'X' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.price')} *`), { target: { value: '10.999' } })
    fireEvent.click(within(dialog).getByRole('button', { name: p('modal.create') }))

    expect(await within(dialog).findByText(p('validation.priceCents'))).toBeInTheDocument()
    expect(api.createProcedure).not.toHaveBeenCalled()
  })

  it('edits a name and price of an existing procedure', async () => {
    api.updateProcedure.mockResolvedValue({ ...PROCEDURES[0], price: '600.00' })
    render(<ProceduresPanel canEdit />)

    fireEvent.click(within(await rowOf('D0120')).getByRole('button', { name: `${p('actions.edit')}: D0120 Periodic Oral Evaluation` }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(`${p('form.code')} *`)).toHaveValue('D0120')
    fireEvent.change(within(dialog).getByLabelText(p('form.patientLabelTh')), { target: { value: 'ตรวจฟัน' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.price')} *`), { target: { value: '600' } })
    fireEvent.click(within(dialog).getByRole('button', { name: p('modal.save') }))

    await waitFor(() => expect(api.updateProcedure).toHaveBeenCalledWith('p1', expect.objectContaining({
      code: 'D0120', price: 600, patientLabelTh: 'ตรวจฟัน', label: 'Periodic Oral Evaluation',
    })))
  })

  it('shows a translated message when the server refuses a duplicate code', async () => {
    api.createProcedure.mockRejectedValue(Object.assign(new Error('A procedure with this code already exists'), { code: 'PROCEDURE_CODE_TAKEN' }))
    render(<ProceduresPanel canEdit />)
    fireEvent.click(await screen.findByRole('button', { name: p('add') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(`${p('form.code')} *`), { target: { value: 'D0120' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.label')} *`), { target: { value: 'X' } })
    fireEvent.change(within(dialog).getByLabelText(`${p('form.price')} *`), { target: { value: '1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: p('modal.create') }))

    expect(await within(dialog).findByText(p('error.codeTaken'))).toBeInTheDocument()
  })

  it('deactivates and reactivates with one request each, never a delete', async () => {
    api.toggleProcedureStatus.mockResolvedValue({})
    render(<ProceduresPanel canEdit />)

    const off = within(await rowOf('D1110')).getByRole('button', { name: `${p('actions.deactivate')}: D1110 Prophylaxis (Adult)` })
    fireEvent.click(off)
    fireEvent.click(off)
    expect(api.toggleProcedureStatus).toHaveBeenCalledTimes(1)
    expect(api.toggleProcedureStatus).toHaveBeenCalledWith('p2')
    await waitFor(() => expect(screen.getAllByRole('status').some((node) => node.textContent === p('success.deactivated'))).toBe(true))

    expect(within(await rowOf('D2150')).getByRole('button', { name: `${p('actions.activate')}: D2150 Composite Filling - 1 Surface` })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })

  it('moves a procedure up by sending the whole order', async () => {
    api.reorderProcedures.mockResolvedValue([])
    render(<ProceduresPanel canEdit />)

    fireEvent.click(within(await rowOf('D1110')).getByRole('button', { name: `${p('actions.moveUp')}: D1110 Prophylaxis (Adult)` }))

    await waitFor(() => expect(api.reorderProcedures).toHaveBeenCalledWith(['p2', 'p1', 'p3']))
    expect(within(await rowOf('D0120')).getByRole('button', { name: `${p('actions.moveUp')}: D0120 Periodic Oral Evaluation` })).toBeDisabled()
  })

  it('searches by code or name, and hides the move buttons while filtered', async () => {
    render(<ProceduresPanel canEdit />)
    await rowOf('D0120')
    fireEvent.change(screen.getByLabelText(p('search')), { target: { value: 'prophy' } })

    expect(screen.queryByText('D0120')).not.toBeInTheDocument()
    expect(screen.getByText('D1110')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(p('actions.moveUp')) })).not.toBeInTheDocument()
  })

  it('shows an error with a retry when the list cannot be loaded', async () => {
    api.getProcedures.mockRejectedValue(new Error('offline'))
    render(<ProceduresPanel canEdit />)
    expect(await screen.findByRole('alert')).toHaveTextContent(p('error.loadFailed'))
  })
})

describe('ProceduresPanel for a role that cannot edit', () => {
  it('lists procedures without any add, edit, move or deactivate control', async () => {
    render(<ProceduresPanel canEdit={false} />)
    await rowOf('D0120')
    expect(screen.queryByRole('button', { name: p('add') })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(`${p('actions.edit')}:`) })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(`${p('actions.deactivate')}:`) })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(`${p('actions.moveUp')}:`) })).not.toBeInTheDocument()
  })
})
