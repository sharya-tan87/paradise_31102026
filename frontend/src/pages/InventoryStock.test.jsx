import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import ExpensesPage from './ExpensesPage'
import StockMovementModal from '../components/StockMovementModal'
import StockHistoryModal from '../components/StockHistoryModal'

vi.mock('../utils/useSession', () => ({ default: vi.fn(() => ({ id: 'a1', username: 'owner', role: 'staff' })) }))
vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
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

const GLOVES = { id: 'i1', itemName: 'ถุงมือยาง (M)', quantity: 3, reorderLevel: 5, unitCost: '120.00', supplier: null }

beforeEach(async () => {
  await i18n.changeLanguage('th')
})
afterEach(() => vi.clearAllMocks())

const s = (key, options) => i18n.t(`expenseInventory.stock.${key}`, options)

describe('Inventory stock in / out on the inventory tab', () => {
  const openInventory = async () => {
    api.getExpenses.mockResolvedValue([])
    api.getInventory.mockResolvedValue([GLOVES])
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole('tab', { name: i18n.t('expenseInventory.tabs.inventory') }))
    await screen.findAllByText(GLOVES.itemName)
  }

  it('records a stock-in in 2 clicks and shows the new balance and low-stock state at once', async () => {
    api.recordStockMovement.mockResolvedValue({
      item: { ...GLOVES, quantity: 13 },
      movement: { id: 'm1', type: 'in', quantity: 10, balanceAfter: 13 },
    })
    await openInventory()
    expect(screen.getAllByText(i18n.t('expenseInventory.inventoryTable.lowStock')).length).toBeGreaterThan(0)

    // click 1: Stock in (the desktop table and the mobile cards both render; use the first)
    fireEvent.click(screen.getAllByRole('button', { name: `${s('in')}: ${GLOVES.itemName}` })[0])
    const dialog = await screen.findByRole('dialog', { name: s('title.in', { name: GLOVES.itemName }) })
    fireEvent.change(within(dialog).getByLabelText(s('quantityIn'), { exact: false }), { target: { value: '10' } })
    expect(within(dialog).getByText('13')).toBeInTheDocument() // live preview of the balance after saving
    // click 2: save
    fireEvent.click(within(dialog).getByRole('button', { name: s('confirm.in') }))

    await waitFor(() => expect(api.recordStockMovement).toHaveBeenCalledWith('i1', { type: 'in', quantity: 10, note: null }))
    expect(await screen.findByText(s('recorded.in', { name: GLOVES.itemName, quantity: '10', balance: '13' }))).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(i18n.t('expenseInventory.inventoryTable.lowStock'))).not.toBeInTheDocument()
    expect(api.getInventory).toHaveBeenCalledTimes(1) // updated from the answer, no reload needed
  })

  it('opens straight on the inventory tab from ?tab=inventory, with the quantity ready to type', async () => {
    api.getExpenses.mockResolvedValue([])
    api.getInventory.mockResolvedValue([GLOVES])
    render(<MemoryRouter initialEntries={['/dashboard/expenses?tab=inventory']}><ExpensesPage /></MemoryRouter>)

    expect(screen.getByRole('tab', { name: i18n.t('expenseInventory.tabs.inventory') })).toHaveAttribute('aria-selected', 'true')
    await screen.findAllByText(GLOVES.itemName)
    expect(api.getExpenses).not.toHaveBeenCalled()

    fireEvent.click(screen.getAllByRole('button', { name: `${s('out')}: ${GLOVES.itemName}` })[0])
    const dialog = await screen.findByRole('dialog', { name: s('title.out', { name: GLOVES.itemName }) })
    await waitFor(() => expect(within(dialog).getByLabelText(s('quantityOut'), { exact: false })).toHaveFocus())
  })

  it('opens the movement history from the row', async () => {
    api.getStockMovements.mockResolvedValue({ item: GLOVES, data: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 0 } })
    await openInventory()

    fireEvent.click(screen.getAllByRole('button', { name: `${s('historyAction')}: ${GLOVES.itemName}` })[0])

    expect(await screen.findByText(s('history.empty'))).toBeInTheDocument()
    expect(api.getStockMovements).toHaveBeenCalledWith('i1', { page: 1, limit: 20 })
  })
})

describe('StockMovementModal', () => {
  const renderModal = (type, item = GLOVES) => {
    const onRecorded = vi.fn()
    render(<StockMovementModal item={item} type={type} onClose={vi.fn()} onRecorded={onRecorded} />)
    return onRecorded
  }

  it('blocks a stock-out larger than the balance before calling the server', async () => {
    renderModal('out')
    const input = screen.getByLabelText(s('quantityOut'), { exact: false })
    fireEvent.change(input, { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: s('confirm.out') }))

    const message = await screen.findByText(s('errors.exceedsBalance', { balance: 3 }))
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toContain(message.id)
    expect(api.recordStockMovement).not.toHaveBeenCalled()
  })

  it('explains that an empty item cannot be issued', () => {
    renderModal('out', { ...GLOVES, quantity: 0 })
    expect(screen.getByText(s('outOfStock'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: s('confirm.out') })).not.toBeInTheDocument()
  })

  it('requires a reason for an adjustment and sends the counted quantity', async () => {
    api.recordStockMovement.mockResolvedValue({ item: { ...GLOVES, quantity: 1 }, movement: { type: 'adjust', quantity: -2 } })
    const onRecorded = renderModal('adjust')
    fireEvent.change(screen.getByLabelText(s('countedQuantity'), { exact: false }), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: s('confirm.adjust') }))
    expect(await screen.findByText(s('errors.noteRequired'))).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(s('note'), { exact: false }), { target: { value: 'นับสต็อกสิ้นเดือน' } })
    fireEvent.click(screen.getByRole('button', { name: s('confirm.adjust') }))

    await waitFor(() => expect(api.recordStockMovement).toHaveBeenCalledWith('i1', { type: 'adjust', quantity: 1, note: 'นับสต็อกสิ้นเดือน' }))
    expect(onRecorded).toHaveBeenCalled()
  })

  it('shows a Thai message when someone else issued the stock first', async () => {
    api.recordStockMovement.mockRejectedValue({ status: 409, code: 'INSUFFICIENT_STOCK', message: 'Not enough stock: only 1 in stock' })
    renderModal('out')
    fireEvent.change(screen.getByLabelText(s('quantityOut'), { exact: false }), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: s('confirm.out') }))

    expect(await screen.findByRole('alert')).toHaveTextContent(s('errors.insufficient'))
  })
})

describe('StockHistoryModal', () => {
  it('lists movements with signed quantities, balance and who recorded them, and pages back', async () => {
    api.getStockMovements.mockResolvedValue({
      item: GLOVES,
      data: [
        { id: 'm2', type: 'out', quantity: -2, balanceAfter: 3, note: 'ห้องทำฟัน 2', created_at: '2026-12-05T03:00:00.000Z', performer: { firstName: 'Nok', lastName: 'Staff' } },
        { id: 'm1', type: 'in', quantity: 5, balanceAfter: 5, note: null, created_at: '2026-12-01T03:00:00.000Z', performer: null },
      ],
      pagination: { total: 42, page: 1, limit: 20, totalPages: 3 },
    })
    render(<StockHistoryModal item={GLOVES} onClose={vi.fn()} />)

    expect((await screen.findAllByText('-2')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('+5').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Nok Staff').length).toBeGreaterThan(0)
    expect(screen.getAllByText(s('history.system')).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: s('history.older') }))
    await waitFor(() => expect(api.getStockMovements).toHaveBeenLastCalledWith('i1', { page: 2, limit: 20 }))
  })

  it('shows an error with a retry', async () => {
    api.getStockMovements.mockRejectedValueOnce({ message: 'down' }).mockResolvedValueOnce({ item: GLOVES, data: [], pagination: { totalPages: 0 } })
    render(<StockHistoryModal item={GLOVES} onClose={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: i18n.t('errorNotice.retry') }))

    expect(await screen.findByText(s('history.empty'))).toBeInTheDocument()
  })
})
