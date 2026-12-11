import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import appSource from '../routes/AppRoutes.jsx?raw'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import DashboardLayout from './DashboardLayout'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('./Header', () => ({ default: () => null }))
vi.mock('../services/api', () => ({ logout: vi.fn() }))

// Allowed roles per guarded route, read from routes/AppRoutes.jsx so the menu can never drift from the router.
const parseRouteRoles = (source) => {
  const constants = Object.fromEntries(
    [...source.matchAll(/const (\w+_ROLES) = (\[[^\]]*\]);/g)].map(([, name, list]) => [name, JSON.parse(list.replace(/'/g, '"'))]),
  )
  return Object.fromEntries(
    [...source.matchAll(/path: '([^']+)', element: guarded\((\w+|\[[^\]]*\])/g)].map(([, path, roles]) => [
      path,
      constants[roles] || JSON.parse(roles.replace(/'/g, '"')),
    ]),
  )
}
const ROUTE_ROLES = parseRouteRoles(appSource)

const renderLayout = (role, extra = {}) => {
  useSession.mockReturnValue({ accessToken: 'tok', id: 'u1', username: 'someone', role, ...extra })
  render(
    <MemoryRouter initialEntries={[`/dashboard/${role}`]}>
      <DashboardLayout title="Test">content</DashboardLayout>
    </MemoryRouter>,
  )
  // The desktop sidebar is always rendered; the mobile drawer only when opened
  return within(screen.getByRole('navigation')).getAllByRole('link').map((link) => link.getAttribute('href'))
}

describe('DashboardLayout sidebar', () => {
  beforeEach(() => i18n.changeLanguage('th'))
  afterEach(() => vi.clearAllMocks())

  it('reads the guarded routes from App.jsx', () => {
    expect(ROUTE_ROLES['/dashboard/reports']).toEqual(['manager', 'admin'])
    expect(ROUTE_ROLES['/dashboard/admin/users']).toEqual(['manager', 'admin'])
  })

  it('gives an admin a link to every admin screen, including Reports', () => {
    const hrefs = renderLayout('admin')
    ;[
      '/dashboard/admin',
      '/dashboard/admin/users',
      '/dashboard/admin/services',
      '/dashboard/expenses',
      '/dashboard/analytics',
      '/dashboard/reports',
    ].forEach((href) => expect(hrefs, href).toContain(href))
  })

  it('labels the analytics and reports links distinctly', () => {
    renderLayout('admin')
    const nav = within(screen.getByRole('navigation'))
    expect(nav.getByRole('link', { name: i18n.t('executiveDashboard.title') })).toHaveAttribute('href', '/dashboard/analytics')
    expect(nav.getByRole('link', { name: i18n.t('staffDashboard.nav.reports') })).toHaveAttribute('href', '/dashboard/reports')
  })

  it.each(['admin', 'manager', 'dentist', 'staff'])('never links %s to a route that role is not allowed on', (role) => {
    renderLayout(role).forEach((href) => {
      const allowed = ROUTE_ROLES[href]
      expect(allowed, `${href} is not a guarded route`).toBeDefined()
      expect(allowed, href).toContain(role)
    })
  })

  it('hides management links from staff', () => {
    const hrefs = renderLayout('staff')
    expect(hrefs).not.toContain('/dashboard/analytics')
    expect(hrefs).not.toContain('/dashboard/reports')
    expect(hrefs).not.toContain('/dashboard/admin/users')
  })

  it('shows the audit log to admins only', () => {
    expect(ROUTE_ROLES['/dashboard/audit-log']).toEqual(['admin'])
    expect(renderLayout('admin')).toContain('/dashboard/audit-log')
    expect(screen.getByRole('link', { name: 'บันทึกการใช้งานระบบ' })).toHaveAttribute('href', '/dashboard/audit-log')
  })

  it.each(['manager', 'dentist', 'staff'])('does not link %s to the audit log', (role) => {
    expect(renderLayout(role)).not.toContain('/dashboard/audit-log')
  })

  it('gives the mobile menu button a 44px touch target', () => {
    renderLayout('admin')
    const button = screen.getByRole('button', { name: i18n.t('dashboardLayout.openMenu') })
    expect(button).toHaveClass('min-h-[44px]', 'min-w-[44px]')
  })
  it('offers Logout in the sidebar itself', () => {
    renderLayout('staff', { firstName: 'Malee', lastName: 'Sukjai' })
    expect(screen.getByRole('button', { name: i18n.t('header.logout') })).toBeInTheDocument()
    expect(screen.getByText('Malee Sukjai')).toBeInTheDocument()
  })

  it('labels the booking-request queue "คำขอนัดหมาย"', () => {
    renderLayout('staff')
    expect(screen.getByRole('link', { name: 'คำขอนัดหมาย' })).toHaveAttribute('href', '/dashboard/queue')
  })

  it('groups the admin menu under section labels', () => {
    renderLayout('admin')
    ;['clinic', 'finance', 'management'].forEach((group) => {
      expect(screen.getByRole('group', { name: i18n.t(`staffDashboard.navGroup.${group}`) })).toBeInTheDocument()
    })
    const management = screen.getByRole('group', { name: i18n.t('staffDashboard.navGroup.management') })
    expect(within(management).getByRole('link', { name: i18n.t('staffDashboard.nav.services') })).toBeInTheDocument()
  })

  it('shows no section labels when a role has only one section', () => {
    renderLayout('dentist')
    expect(screen.queryAllByRole('group')).toHaveLength(0)
  })

  it('gives the mobile drawer an accessible name', async () => {
    renderLayout('admin')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('dashboardLayout.openMenu') }))
    expect(await screen.findByRole('dialog', { name: i18n.t('staffDashboard.menu') })).toBeInTheDocument()
  })
})
