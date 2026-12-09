import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import ViewReceiptModal from './ViewReceiptModal'

const invoice = {
  id: 'i1',
  invoiceNumber: 'INV-2026-00019',
  patientHN: 'HN-00007',
  patient: { firstName: 'QA', lastName: 'Patient' },
  lineItems: [{ description: 'Crown', cost: 8000 }],
  subtotal: '8000.00',
  discount: '500.00',
  vatIncluded: true,
  taxAmount: '525.00',
  totalAmount: '8025.00',
  amountPaid: '3000.00',
  payments: [{ id: 'p1', amount: '3000.00', paymentMethod: 'cash', paymentDate: '2026-12-09' }]
}

describe('ViewReceiptModal', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
  })

  it('explains subtotal, discount and VAT so the receipt totals add up', () => {
    render(<ViewReceiptModal isOpen invoice={invoice} onClose={() => {}} />)
    expect(screen.getAllByText('฿8,000.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('-฿500.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('฿525.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('฿8,025.00').length).toBeGreaterThan(0)
  })
})
