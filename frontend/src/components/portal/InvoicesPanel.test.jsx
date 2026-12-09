import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import InvoicesPanel from './InvoicesPanel'

const invoice = (extra) => ({
  invoiceNumber: 'INV-1',
  invoiceDate: '2026-11-01',
  paymentStatus: 'unpaid',
  total: 856,
  balance: 856,
  lineItems: [{ description: 'Scaling', cost: 900 }],
  payments: [],
  ...extra,
})

const open = (inv) => {
  render(<InvoicesPanel resource={{ data: { linked: true, invoices: [inv] }, loading: false, error: null, reload: () => {} }} />)
  fireEvent.click(screen.getByRole('button', { name: /Show details/ }))
  return screen.queryByTestId('invoice-breakdown')
}

describe('InvoicesPanel totals breakdown', () => {
  beforeEach(() => i18n.changeLanguage('en'))

  it('shows subtotal, discount and VAT before the total so the figures add up', () => {
    const box = open(invoice({ subtotal: 900, discount: 100, vatIncluded: true, taxAmount: 56 }))
    expect(within(box).getByText('฿900.00')).toBeInTheDocument()
    expect(within(box).getByText('-฿100.00')).toBeInTheDocument()
    expect(within(box).getByText('VAT')).toBeInTheDocument()
    expect(within(box).getByText('฿56.00')).toBeInTheDocument()
    expect(within(box).getByText('฿856.00')).toBeInTheDocument()
  })

  it('omits the discount and VAT rows when they are zero', () => {
    const box = open(invoice({ total: 900, balance: 900, subtotal: 900, discount: 0, vatIncluded: false, taxAmount: 0 }))
    expect(within(box).queryByText('Discount')).not.toBeInTheDocument()
    expect(within(box).queryByText('VAT')).not.toBeInTheDocument()
    expect(within(box).getByText('Subtotal')).toBeInTheDocument()
  })

  it('shows no breakdown when the server sent none', () => {
    expect(open(invoice({}))).toBeNull()
  })
})
