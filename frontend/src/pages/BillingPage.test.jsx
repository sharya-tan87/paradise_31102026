import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import BillingPage from './BillingPage'
import CreateInvoiceModal from '../components/CreateInvoiceModal'
import ViewInvoiceModal from '../components/ViewInvoiceModal'
import { stubProcedures } from '../test/procedureFixtures'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({
  getInvoices: vi.fn(),
  getInvoice: vi.fn(),
  searchPatients: vi.fn(),
  getTreatments: vi.fn(),
  createInvoice: vi.fn(),
  recordPayment: vi.fn(),
  getProcedures: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 'u1' })),
}))

const b = (key, options) => i18n.t(`billingPage.${key}`, options)

const PATIENT = { hn: 'HN-00007', firstName: 'QA', lastName: 'Patient' }
const UNPAID = {
  id: 'inv-1',
  invoiceNumber: 'INV-2026-00001',
  patientHN: PATIENT.hn,
  patient: PATIENT,
  invoiceDate: '2026-12-01',
  lineItems: [{ treatmentId: 't1', description: 'Crown', date: '2026-12-01', cost: 1000 }],
  subtotal: '1000.00',
  discount: '0.00',
  vatIncluded: false,
  taxAmount: '0.00',
  totalAmount: '1000.00',
  amountPaid: '0.00',
  paymentStatus: 'unpaid',
  payments: [],
}
const TREATMENT = {
  id: 't9', procedureCodes: ['D0120', 'D1110'], description: null, estimatedCost: '1300.00', treatmentDate: '2026-12-01', status: 'completed',
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  api.getInvoices.mockResolvedValue([UNPAID])
  stubProcedures(api)
})
afterEach(() => vi.clearAllMocks())

describe('BillingPage row actions', () => {
  it('shows a busy, disabled action while the invoice loads, then offers payment from the invoice', async () => {
    let finish
    api.getInvoice.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(<MemoryRouter><BillingPage /></MemoryRouter>)

    const view = await screen.findByRole('button', { name: `${b('actions.view')} ${UNPAID.invoiceNumber}` })
    fireEvent.click(view)
    expect(view).toHaveAttribute('aria-busy', 'true')
    expect(view).toBeDisabled()
    // Other actions wait instead of starting a second request
    expect(screen.getByRole('button', { name: `${b('actions.pay')} ${UNPAID.invoiceNumber}` })).toBeDisabled()

    finish(UNPAID)
    const invoiceDialog = await screen.findByRole('dialog', { name: b('invoice.title', { number: UNPAID.invoiceNumber }) })
    expect(view).not.toBeDisabled()
    // The invoice document sits under the dialog title: no second h1 inside the dialog
    expect(within(invoiceDialog).queryByRole('heading', { level: 1 })).not.toBeInTheDocument()

    // Balance due: the invoice offers to take payment, which replaces it with the payment form
    fireEvent.click(within(invoiceDialog).getByRole('button', { name: b('actions.takePayment') }))
    expect(await screen.findByRole('dialog', { name: b('payment.title', { number: UNPAID.invoiceNumber }) })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
  })

  it('creates an invoice and takes the payment straight from the success screen', async () => {
    api.getTreatments.mockResolvedValue([TREATMENT])
    api.createInvoice.mockResolvedValue({ ...UNPAID, id: 'inv-2', invoiceNumber: 'INV-2026-00002', patient: undefined, totalAmount: '1300.00' })
    render(
      <MemoryRouter initialEntries={[{ pathname: '/dashboard/billing', state: { autoOpen: true, patient: PATIENT } }]}>
        <BillingPage />
      </MemoryRouter>
    )

    const createDialog = await screen.findByRole('dialog', { name: b('createModal.title') })
    // A treatment without a description is listed by its procedure names, not raw codes
    expect(await within(createDialog).findByText('Periodic Oral Evaluation, Prophylaxis (Adult)')).toBeInTheDocument()
    fireEvent.click(within(createDialog).getByRole('button', { name: b('createModal.create') }))

    fireEvent.click(await within(createDialog).findByRole('button', { name: b('actions.takePayment') }))
    const paymentDialog = await screen.findByRole('dialog', { name: b('payment.title', { number: 'INV-2026-00002' }) })
    expect(within(paymentDialog).getByText('QA Patient')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
  })
})

describe('Billing modals without a payment handler', () => {
  it('CreateInvoiceModal success screen offers only Close', async () => {
    api.getTreatments.mockResolvedValue([TREATMENT])
    api.createInvoice.mockResolvedValue({ ...UNPAID, id: 'inv-3' })
    render(<CreateInvoiceModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} initialPatient={PATIENT} />)

    fireEvent.click(await screen.findByRole('button', { name: b('createModal.create') }))
    expect(await screen.findByText(b('createModal.successTitle'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: b('actions.takePayment') })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: b('close') })).toBeInTheDocument()
  })

  it('ViewInvoiceModal offers payment only while a balance is due', () => {
    const onTakePayment = vi.fn()
    const { rerender } = render(<ViewInvoiceModal isOpen invoice={UNPAID} onClose={vi.fn()} onTakePayment={onTakePayment} />)
    fireEvent.click(screen.getByRole('button', { name: b('actions.takePayment') }))
    expect(onTakePayment).toHaveBeenCalledTimes(1)

    rerender(<ViewInvoiceModal isOpen invoice={{ ...UNPAID, amountPaid: '1000.00', paymentStatus: 'paid' }} onClose={vi.fn()} onTakePayment={onTakePayment} />)
    expect(screen.queryByRole('button', { name: b('actions.takePayment') })).not.toBeInTheDocument()
  })
})
