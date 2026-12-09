import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import AnalyticsDashboard from './AnalyticsDashboard'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({ API_ORIGIN: '', getDashboardAnalytics: vi.fn() }))

const CHARTS = { monthlyRevenue: [], patientGrowth: [], statusBreakdown: [] }

const response = (overrides = {}) => ({
  period: { dateRange: '6months', startDate: '2026-07-01', endDate: '2026-12-06' },
  previousPeriod: { startDate: '2026-01-23', endDate: '2026-06-30' },
  kpis: { totalRevenue: 15000, activePatients: 40, appointments: 30, fillRate: 75 },
  comparison: { totalRevenue: 10000, appointments: 40, fillRate: 70 },
  charts: CHARTS,
  ...overrides,
})

const tile = (titleKey) => screen.getByText(i18n.t(titleKey)).closest('div.p-6')

const renderPage = () => render(<MemoryRouter><AnalyticsDashboard /></MemoryRouter>)

beforeEach(() => i18n.changeLanguage('th'))
afterEach(() => vi.clearAllMocks())

describe('AnalyticsDashboard KPI tiles follow the selected period', () => {
  it('labels the period tiles with the period dates and compares with the preceding period', async () => {
    api.getDashboardAnalytics.mockResolvedValue(response())
    renderPage()
    await screen.findByText('฿15,000.00')

    const revenue = tile('executiveDashboard.kpi.revenue')
    expect(revenue).toHaveTextContent('1 ก.ค. 2569 – 6 ธ.ค. 2569')
    expect(revenue).toHaveTextContent('+50% เทียบกับ 23 ม.ค. 2569 – 30 มิ.ย. 2569')

    expect(tile('executiveDashboard.kpi.appointments')).toHaveTextContent('−25% เทียบกับ')
    expect(tile('executiveDashboard.kpi.fillRate')).toHaveTextContent('+5 จุด เทียบกับ')
    // Active patients is a headcount now, not a period figure: no period dates, no trend.
    const active = tile('executiveDashboard.kpi.activePatients')
    expect(active).toHaveTextContent(i18n.t('executiveDashboard.kpi.asOfToday'))
    expect(active).not.toHaveTextContent('เทียบกับ')
  })

  it('says when the preceding period has nothing to compare against', async () => {
    api.getDashboardAnalytics.mockResolvedValue(response({
      comparison: { totalRevenue: 0, appointments: 0, fillRate: null },
    }))
    renderPage()
    await screen.findByText('฿15,000.00')
    expect(tile('executiveDashboard.kpi.revenue')).toHaveTextContent('ไม่มีข้อมูลให้เทียบในช่วง 23 ม.ค. 2569 – 30 มิ.ย. 2569')
    expect(tile('executiveDashboard.kpi.fillRate')).toHaveTextContent('ไม่มีข้อมูลให้เทียบ')
  })

  it('keeps last 6 months as the default and refetches the tiles for a new period', async () => {
    api.getDashboardAnalytics.mockResolvedValue(response())
    renderPage()
    await screen.findByText('฿15,000.00')
    expect(api.getDashboardAnalytics).toHaveBeenLastCalledWith({ dateRange: '6months' })

    api.getDashboardAnalytics.mockResolvedValue(response({
      period: { dateRange: 'thisMonth', startDate: '2026-12-01', endDate: '2026-12-06' },
      previousPeriod: { startDate: '2026-11-25', endDate: '2026-11-30' },
      kpis: { totalRevenue: 2000, activePatients: 40, appointments: 4, fillRate: 50 },
      comparison: { totalRevenue: 2000, appointments: 2, fillRate: 50 },
    }))
    fireEvent.change(screen.getByLabelText(i18n.t('executiveDashboard.dateRange.label')), { target: { value: 'thisMonth' } })

    await screen.findByText('฿2,000.00')
    expect(api.getDashboardAnalytics).toHaveBeenLastCalledWith({ dateRange: 'thisMonth' })
    const revenue = tile('executiveDashboard.kpi.revenue')
    expect(revenue).toHaveTextContent('1 ธ.ค. 2569 – 6 ธ.ค. 2569')
    expect(within(revenue).getByText(/0% เทียบกับ 25 พ.ย. 2569 – 30 พ.ย. 2569/)).toBeInTheDocument()
    expect(tile('executiveDashboard.kpi.appointments')).toHaveTextContent('+100% เทียบกับ')
  })
})

describe('AnalyticsDashboard charts', () => {
  it('shows the empty state when every month of the period is zero', async () => {
    api.getDashboardAnalytics.mockResolvedValue(response({
      charts: {
        monthlyRevenue: [{ month: 'Nov 26', revenue: 0 }, { month: 'Dec 26', revenue: 0 }],
        patientGrowth: [{ month: 'Nov 26', count: 0 }, { month: 'Dec 26', count: 0 }],
        statusBreakdown: [],
      },
    }))
    renderPage()
    await screen.findByText('฿15,000.00')
    expect(screen.getAllByText(i18n.t('executiveDashboard.noData'))).toHaveLength(3)
  })
})
