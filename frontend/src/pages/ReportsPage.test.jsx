import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import api from '../services/api'
import ReportsPage from './ReportsPage'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({ default: { get: vi.fn() } }))

describe('ReportsPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    window.URL.createObjectURL = vi.fn(() => 'blob:report')
    window.URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('requests the selected report as a blob and confirms the download', async () => {
    api.get.mockResolvedValue({ data: new Blob(['x']) })
    render(<ReportsPage />)

    fireEvent.click(screen.getByRole('button', { name: i18n.t('reportsPage.generate') }))

    // The live region is always mounted; the confirmation is the text it receives.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/p-and-l_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf/))
    const [url, config] = api.get.mock.calls[0]
    expect(url).toBe('/reports/p-and-l')
    expect(config).toMatchObject({ responseType: 'blob', params: { format: 'pdf', lang: 'th' } })
  })

  it('asks for the report in English when the interface is in English', async () => {
    await i18n.changeLanguage('en')
    api.get.mockResolvedValue({ data: new Blob(['x']) })
    render(<ReportsPage />)

    fireEvent.click(screen.getByRole('button', { name: i18n.t('reportsPage.generate') }))

    await waitFor(() => expect(screen.getByRole('status')).not.toBeEmptyDOMElement())
    expect(api.get.mock.calls.at(-1)[1].params).toMatchObject({ lang: 'en' })
  })

  it('shows the server error when generation fails', async () => {
    api.get.mockRejectedValue({ status: 500, message: 'Failed to generate P&L report' })
    render(<ReportsPage />)

    fireEvent.click(screen.getByRole('button', { name: i18n.t('reportsPage.generate') }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to generate P&L report')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
