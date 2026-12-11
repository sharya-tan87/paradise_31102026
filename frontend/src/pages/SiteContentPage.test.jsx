import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import DashboardLayout from '../components/DashboardLayout'
import SiteContentPage from './SiteContentPage'

const lists = vi.hoisted(() => ({ promotions: vi.fn(), testimonials: vi.fn() }))

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  logout: vi.fn(),
  siteContentApi: (kind) => ({ list: lists[kind] }),
}))

const w = (key) => i18n.t(`websiteContent.${key}`)
const renderAt = (ui) => render(<MemoryRouter initialEntries={['/dashboard/site-content']}>{ui}</MemoryRouter>)

beforeEach(async () => {
  await i18n.changeLanguage('th')
  useSession.mockReturnValue({ id: 'm1', username: 'manager', role: 'manager' })
  lists.promotions.mockResolvedValue([{ id: 'p1', titleTh: 'จัดฟัน', icon: 'star', published: true }])
  lists.testimonials.mockResolvedValue([{ id: 't1', authorNameTh: 'คุณสมหญิง', quoteTh: 'ดีมาก', rating: 5, published: false }])
})
afterEach(() => vi.clearAllMocks())

describe('SiteContentPage', () => {
  it('opens on the promotions list, with the Edit button one click away', async () => {
    renderAt(<SiteContentPage />)
    expect(screen.getByRole('heading', { level: 1, name: w('title') })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: w('tabs.promotions') })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('button', { name: `${w('actions.edit')}: จัดฟัน` })).toBeInTheDocument()
    expect(lists.testimonials).not.toHaveBeenCalled()
  })

  it('switches to the testimonials list', async () => {
    renderAt(<SiteContentPage />)
    fireEvent.click(screen.getByRole('tab', { name: w('tabs.testimonials') }))
    expect(await screen.findByRole('heading', { level: 3, name: 'คุณสมหญิง' })).toBeInTheDocument()
    expect(screen.getByText(w('status.draft'))).toBeInTheDocument()
  })
})

describe('sidebar link to Website content', () => {
  const linkFor = (role) => {
    useSession.mockReturnValue({ id: 'u1', username: role, role })
    renderAt(<DashboardLayout><p>content</p></DashboardLayout>)
    const nav = screen.getAllByRole('navigation', { name: i18n.t('staffDashboard.menu') })[0]
    return within(nav).queryByRole('link', { name: i18n.t('staffDashboard.nav.siteContent') })
  }

  it.each(['manager', 'admin'])('is shown to %s and leads to the page', (role) => {
    expect(linkFor(role)).toHaveAttribute('href', '/dashboard/site-content')
  })

  it.each(['staff', 'dentist'])('is not shown to %s', (role) => {
    expect(linkFor(role)).toBeNull()
  })
})
