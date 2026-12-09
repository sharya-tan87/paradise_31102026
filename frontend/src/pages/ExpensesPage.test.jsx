import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { formatTHB } from '../utils/money'
import ExpensesPage from './ExpensesPage'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({
  getExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
  getInventory: vi.fn(),
  createInventoryItem: vi.fn(),
  updateInventoryItem: vi.fn(),
  deleteInventoryItem: vi.fn(),
  recordStockMovement: vi.fn(),
  getStockMovements: vi.fn(),
}))

const t = (key, options) => i18n.t(`expenseInventory.${key}`, options)

const EXPENSES = [
  { id: 'e1', expenseDate: '2026-12-02', category: 'Supplies', description: 'Gloves', amount: '0.10', vendor: 'Dental Depot', receiptUrl: 'https://example.com/r1.pdf' },
  { id: 'e2', expenseDate: '2026-12-01', category: 'Rent', description: 'December rent', amount: '0.20', vendor: null, receiptUrl: null },
  { id: 'e3', expenseDate: '2026-12-01', category: 'Other', description: 'Odd link', amount: '1500.00', vendor: null, receiptUrl: 'javascript:alert(1)' },
]

const ITEMS = [
  { id: 'i1', itemName: 'Gloves (M)', quantity: 4, reorderLevel: 5, unitCost: '120.00', supplier: 'Dental Depot' },
  { id: 'i2', itemName: 'Masks', quantity: 50, reorderLevel: 10, unitCost: '2.50', supplier: null },
]

const renderPage = () => render(<MemoryRouter><ExpensesPage /></MemoryRouter>)

const openInventory = async () => {
  fireEvent.click(screen.getByRole('tab', { name: t('tabs.inventory') }))
  return screen.findByRole('tabpanel', { name: t('tabs.inventory') })
}

// Each row is rendered twice (desktop table + mobile card), hence the findAll...()[0] lookups below.

beforeEach(async () => {
  await i18n.changeLanguage('en')
  api.getExpenses.mockResolvedValue(EXPENSES)
  api.getInventory.mockResolvedValue(ITEMS)
})
afterEach(() => vi.clearAllMocks())

describe('ExpensesPage: expenses', () => {
  it('lists expenses and totals them without floating-point drift', async () => {
    renderPage()
    expect((await screen.findAllByText('December rent')).length).toBeGreaterThan(0)
    const totalCard = screen.getByText(t('totalExpenses')).parentElement
    expect(totalCard).toHaveTextContent(formatTHB(1500.3))
    expect(api.getExpenses).toHaveBeenCalledWith({})
  })

  it('links to the receipt only when the stored link is http(s)', async () => {
    renderPage()
    const links = await screen.findAllByRole('link', { name: `${t('viewReceipt')}: Gloves` })
    expect(links[0]).toHaveAttribute('href', 'https://example.com/r1.pdf')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.queryByRole('link', { name: `${t('viewReceipt')}: December rent` })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: `${t('viewReceipt')}: Odd link` })).not.toBeInTheDocument()
  })

  it('sends the category and date filters to the API, and blocks an inverted range', async () => {
    renderPage()
    await screen.findAllByText('Gloves')
    fireEvent.change(screen.getByLabelText(t('filters.category')), { target: { value: 'Rent' } })
    fireEvent.change(screen.getByLabelText(t('filters.startDate')), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText(t('filters.endDate')), { target: { value: '2026-12-31' } })
    await waitFor(() => expect(api.getExpenses).toHaveBeenLastCalledWith({ category: 'Rent', startDate: '2026-12-01', endDate: '2026-12-31' }))

    const calls = api.getExpenses.mock.calls.length
    fireEvent.change(screen.getByLabelText(t('filters.endDate')), { target: { value: '2026-11-01' } })
    expect(await screen.findByRole('alert')).toHaveTextContent(t('errors.dateRange'))
    expect(api.getExpenses.mock.calls.length).toBe(calls)
  })

  it('shows the empty state and a zero total', async () => {
    api.getExpenses.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText(t('expensesTable.noData'))).toBeInTheDocument()
    expect(screen.getByText(t('totalExpenses')).parentElement).toHaveTextContent(formatTHB(0))
  })

  it('shows a load error with a retry that reloads', async () => {
    api.getExpenses.mockRejectedValueOnce({ message: 'Failed to list expenses' })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to list expenses')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('errorNotice.retry') }))
    expect((await screen.findAllByText('Gloves')).length).toBeGreaterThan(0)
  })

  it('creates an expense with the API field names and types', async () => {
    api.createExpense.mockResolvedValue({ id: 'e9' })
    renderPage()
    await screen.findAllByText('Gloves')
    fireEvent.click(screen.getByRole('button', { name: t('addExpense') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Date/), { target: { value: '2026-12-05' } })
    fireEvent.change(within(dialog).getByLabelText(/^Category/), { target: { value: 'Utilities' } })
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: ' Electricity ' } })
    fireEvent.change(within(dialog).getByLabelText(/^Amount/), { target: { value: '1234.5' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('addExpense') }))

    await waitFor(() => expect(api.createExpense).toHaveBeenCalledWith({
      expenseDate: '2026-12-05',
      category: 'Utilities',
      description: 'Electricity',
      amount: 1234.5,
      vendor: null,
      receiptUrl: null,
    }))
    expect(await screen.findByText(t('messages.expenseAdded'))).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not submit a zero amount or a blank description', async () => {
    renderPage()
    await screen.findAllByText('Gloves')
    fireEvent.click(screen.getByRole('button', { name: t('addExpense') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Amount/), { target: { value: '0' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('addExpense') }))

    expect(await within(dialog).findByText(t('expenseForm.errors.amountPositive'))).toBeInTheDocument()
    expect(within(dialog).getByText(t('expenseForm.errors.descriptionRequired'))).toBeInTheDocument()
    expect(api.createExpense).not.toHaveBeenCalled()
  })

  it('edits an expense and keeps the dialog open with the server error when saving fails', async () => {
    api.updateExpense.mockRejectedValueOnce({ message: 'Validation failed', details: [{ field: 'amount', message: 'amount must be greater than 0' }] })
    renderPage()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('edit')}: Gloves` }))[0])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(/^Amount/)).toHaveValue(0.1)
    fireEvent.change(within(dialog).getByLabelText(/^Amount/), { target: { value: '99.99' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('saveChanges') }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('amount must be greater than 0')
    expect(api.updateExpense).toHaveBeenCalledWith('e1', {
      expenseDate: '2026-12-02',
      category: 'Supplies',
      description: 'Gloves',
      amount: 99.99,
      vendor: 'Dental Depot',
      receiptUrl: 'https://example.com/r1.pdf',
    })
  })

  it('deletes an expense only after confirmation', async () => {
    api.deleteExpense.mockResolvedValue({})
    renderPage()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('delete')}: December rent` }))[0])
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('December rent')
    expect(api.deleteExpense).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: t('delete') }))

    await waitFor(() => expect(api.deleteExpense).toHaveBeenCalledWith('e2'))
    expect(await screen.findByText(t('messages.expenseDeleted'))).toBeInTheDocument()
  })
})

describe('ExpensesPage: inventory', () => {
  it('is one click from the page and flags items at or below their reorder level', async () => {
    renderPage()
    const panel = await openInventory()
    expect((await within(panel).findAllByText('Gloves (M)')).length).toBeGreaterThan(0)
    // Low-stock badge: once per rendered copy of the Gloves row, never for Masks (50 > 10)
    expect(within(panel).getAllByText(t('inventoryTable.lowStock'))).toHaveLength(2)
    expect(api.getInventory).toHaveBeenCalledWith({})
  })

  it('asks the API for low-stock items and filters by name locally', async () => {
    renderPage()
    const panel = await openInventory()
    await within(panel).findAllByText('Masks')
    fireEvent.change(within(panel).getByLabelText(t('filters.searchInventory')), { target: { value: 'mask' } })
    expect(within(panel).queryByText('Gloves (M)')).not.toBeInTheDocument()

    fireEvent.change(within(panel).getByLabelText(t('filters.searchInventory')), { target: { value: '' } })
    fireEvent.click(within(panel).getByLabelText(t('filters.lowStock')))
    await waitFor(() => expect(api.getInventory).toHaveBeenLastCalledWith({ lowStock: 'true' }))
  })

  it('creates an item with its starting quantity', async () => {
    api.createInventoryItem.mockResolvedValue({ id: 'i9' })
    renderPage()
    const panel = await openInventory()
    fireEvent.click(within(panel).getByRole('button', { name: t('addItem') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Item/), { target: { value: 'Syringes' } })
    fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${t('inventoryForm.initialQuantity')}`)), { target: { value: '30' } })
    fireEvent.change(within(dialog).getByLabelText(/^Unit cost/), { target: { value: '4.25' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('addItem') }))

    await waitFor(() => expect(api.createInventoryItem).toHaveBeenCalledWith({
      itemName: 'Syringes', quantity: 30, reorderLevel: 10, unitCost: 4.25, supplier: null,
    }))
  })

  it('never sends quantity when editing an item (the API rejects it)', async () => {
    api.updateInventoryItem.mockResolvedValue({})
    renderPage()
    await openInventory()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('edit')}: Gloves (M)` }))[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Reorder level/), { target: { value: '8' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('saveChanges') }))

    await waitFor(() => expect(api.updateInventoryItem).toHaveBeenCalledWith('i1', {
      itemName: 'Gloves (M)', reorderLevel: 8, unitCost: 120, supplier: 'Dental Depot',
    }))
  })

  it('records a stock-out and shows the new balance without reloading', async () => {
    api.recordStockMovement.mockResolvedValue({
      item: { ...ITEMS[1], quantity: 8 },
      movement: { id: 'm1', type: 'out', quantity: -42, balanceAfter: 8 },
    })
    renderPage()
    const panel = await openInventory()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('stock.out')}: Masks` }))[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${t('stock.quantityOut')}`)), { target: { value: '42' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('stock.confirm.out') }))

    await waitFor(() => expect(api.recordStockMovement).toHaveBeenCalledWith('i2', { type: 'out', quantity: 42, note: null }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Masks is now at 8 <= 10, so both items carry the low-stock badge (two rendered copies each)
    expect(within(panel).getAllByText(t('inventoryTable.lowStock'))).toHaveLength(4)
    expect(api.getInventory).toHaveBeenCalledTimes(1)
  })

  it('refuses to issue more than is in stock before calling the API', async () => {
    renderPage()
    await openInventory()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('stock.out')}: Gloves (M)` }))[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${t('stock.quantityOut')}`)), { target: { value: '5' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('stock.confirm.out') }))

    expect(await within(dialog).findByText(t('stock.errors.exceedsBalance', { balance: 4 }))).toBeInTheDocument()
    expect(api.recordStockMovement).not.toHaveBeenCalled()
  })

  it('deletes an item after confirmation', async () => {
    api.deleteInventoryItem.mockResolvedValue({})
    renderPage()
    await openInventory()
    fireEvent.click((await screen.findAllByRole('button', { name: `${t('delete')}: Masks` }))[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: t('delete') }))

    await waitFor(() => expect(api.deleteInventoryItem).toHaveBeenCalledWith('i2'))
  })
})
