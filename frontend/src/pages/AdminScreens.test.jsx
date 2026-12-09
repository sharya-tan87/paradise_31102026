import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import * as api from '../services/api'
import AnalyticsDashboard from './AnalyticsDashboard'
import ExpensesPage from './ExpensesPage'
import StaffDashboard from './StaffDashboard'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../components/StaffProfileModal', () => ({ default: () => null }))
vi.mock('../components/DentistProfileModal', () => ({ default: () => null }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  getDashboardAnalytics: vi.fn(),
  getCalendarAppointments: vi.fn(),
  getDentistProfileByUserId: vi.fn(),
  getDentistDashboardMetrics: vi.fn(),
  getExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
  getInventory: vi.fn(),
  createInventoryItem: vi.fn(),
  updateInventoryItem: vi.fn(),
  deleteInventoryItem: vi.fn(),
}))

const renderAt = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

beforeEach(async () => {
  await i18n.changeLanguage('th')
  useSession.mockReturnValue({ id: 'a1', username: 'owner', role: 'admin', accessToken: 'tok' })
})
afterEach(() => vi.clearAllMocks())

describe('StaffDashboard for management roles', () => {
  beforeEach(() => api.getCalendarAppointments.mockResolvedValue({ success: true, data: [] }))

  it('gives an admin one-click shortcuts to users, analytics, reports and expenses', async () => {
    renderAt(<StaffDashboard />)
    const section = await screen.findByRole('region', { name: i18n.t('staffDashboard.widgets.managementTools') })
    ;['staffDashboard.nav.admin', 'executiveDashboard.title', 'staffDashboard.nav.reports', 'staffDashboard.nav.expenses'].forEach((key) => {
      expect(section).toHaveTextContent(i18n.t(key))
    })
  })

  it('does not show management shortcuts to staff', async () => {
    useSession.mockReturnValue({ id: 's1', username: 'desk', role: 'staff', accessToken: 'tok' })
    renderAt(<StaffDashboard />)
    await screen.findByRole('region', { name: i18n.t('staffDashboard.widgets.quickActions') })
    expect(screen.queryByRole('region', { name: i18n.t('staffDashboard.widgets.managementTools') })).not.toBeInTheDocument()
  })
})

describe('AnalyticsDashboard', () => {
  it('shows KPIs with Thai digit grouping', async () => {
    api.getDashboardAnalytics.mockResolvedValue({
      kpis: { totalRevenue: 1500, activePatients: 1234, appointments: 56, fillRate: 80 },
      charts: { monthlyRevenue: [{ month: 'Dec 26', revenue: 1500 }], patientGrowth: [], statusBreakdown: [] },
    })
    renderAt(<AnalyticsDashboard />)
    expect(await screen.findByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(api.getDashboardAnalytics).toHaveBeenCalledWith({ dateRange: '6months' })
  })

  it('shows a visible error with retry when the API fails', async () => {
    api.getDashboardAnalytics.mockRejectedValue({ status: 500, message: 'Failed to fetch dashboard metrics' })
    renderAt(<AnalyticsDashboard />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch dashboard metrics')
    expect(screen.getByRole('button', { name: i18n.t('errorNotice.retry') })).toBeInTheDocument()
  })
})

describe('ExpensesPage tabs', () => {
  beforeEach(() => {
    api.getExpenses.mockResolvedValue([])
    api.getInventory.mockResolvedValue([])
  })

  it('moves between tabs with the arrow keys and keeps only the selected tab in the Tab order', async () => {
    renderAt(<ExpensesPage />)
    const expensesTab = screen.getByRole('tab', { name: i18n.t('expenseInventory.tabs.expenses') })
    const inventoryTab = screen.getByRole('tab', { name: i18n.t('expenseInventory.tabs.inventory') })
    expect(expensesTab).toHaveAttribute('tabindex', '0')
    expect(inventoryTab).toHaveAttribute('tabindex', '-1')

    expensesTab.focus()
    fireEvent.keyDown(expensesTab, { key: 'ArrowRight' })

    expect(inventoryTab).toHaveAttribute('aria-selected', 'true')
    expect(inventoryTab).toHaveFocus()
    expect(await screen.findByRole('tabpanel', { name: i18n.t('expenseInventory.tabs.inventory') })).toBeInTheDocument()
    expect(api.getInventory).toHaveBeenCalled()
  })
})
