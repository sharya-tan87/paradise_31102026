import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { getAuditLogs } from '../services/api'
import AuditLogPage from './AuditLogPage'

vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({ getAuditLogs: vi.fn() }))

const entry = (overrides = {}) => ({
  id: 'a1',
  createdAt: '2026-12-05T03:15:00.000Z',
  actor: { id: 'u1', username: 'manager1', role: 'manager' },
  action: 'UPDATE',
  entityType: 'expense',
  entityId: 'exp-42',
  changes: { fields: ['amount', 'description'], before: { amount: '100.00' }, after: { amount: '250.00' } },
  ipAddress: '203.0.113.7',
  ...overrides
})

const page = (data, { total = data.length, page: current = 1, totalPages = 1 } = {}) => ({
  success: true,
  data,
  pagination: { total, page: current, limit: 25, totalPages }
})

describe('AuditLogPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
  })
  afterEach(() => vi.clearAllMocks())

  it('lists entries with Thai labels, Buddhist-era dates and what changed', async () => {
    getAuditLogs.mockResolvedValue(page([
      entry(),
      entry({ id: 'a2', action: 'LOGIN_FAILURE', entityType: 'user', entityId: null, actor: { id: null, username: null, role: null }, changes: { metadata: { reason: 'wrong_password' } } })
    ]))
    render(<AuditLogPage />)

    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('manager1')
    expect(rows[1]).toHaveTextContent('ผู้จัดการ')
    expect(rows[1]).toHaveTextContent('แก้ไขข้อมูล')
    expect(rows[1]).toHaveTextContent('ค่าใช้จ่าย')
    expect(rows[1]).toHaveTextContent('จำนวนเงิน: 100.00 → 250.00')
    expect(rows[1]).toHaveTextContent('รายการที่เปลี่ยน: รายละเอียด')
    expect(rows[1]).toHaveTextContent('2569')
    expect(rows[2]).toHaveTextContent('เข้าสู่ระบบไม่สำเร็จ')
    expect(rows[2]).toHaveTextContent('สาเหตุ: รหัสผ่านไม่ถูกต้อง')
    expect(rows[2]).toHaveTextContent('ไม่ทราบผู้ใช้งาน')
    expect(getAuditLogs).toHaveBeenCalledWith({ page: 1, limit: 25 })
  })

  it('sends the chosen filters and starts again from page 1', async () => {
    getAuditLogs.mockResolvedValue(page([entry()]))
    render(<AuditLogPage />)
    await screen.findByRole('table')

    fireEvent.change(screen.getByLabelText('ตั้งแต่วันที่'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('ถึงวันที่'), { target: { value: '2026-12-05' } })
    fireEvent.change(screen.getByLabelText('ผู้ใช้งาน'), { target: { value: ' manager1 ' } })
    fireEvent.change(screen.getByLabelText('การกระทำ'), { target: { value: 'DELETE' } })
    fireEvent.change(screen.getByLabelText('ประเภทข้อมูล'), { target: { value: 'patient' } })
    fireEvent.click(screen.getByRole('button', { name: 'ค้นหา' }))

    await waitFor(() => expect(getAuditLogs).toHaveBeenLastCalledWith({
      page: 1, limit: 25, from: '2026-12-01', to: '2026-12-05', actor: 'manager1', action: 'DELETE', entityType: 'patient'
    }))
  })

  it('offers treatment, appointment and appointment_request as entity filters with Thai labels', async () => {
    getAuditLogs.mockResolvedValue(page([entry()]))
    render(<AuditLogPage />)
    await screen.findByRole('table')
    const select = screen.getByLabelText('ประเภทข้อมูล')
    for (const label of ['การรักษา', 'นัดหมาย', 'คำขอนัดหมาย']) {
      expect(within(select).getByRole('option', { name: label })).toBeTruthy()
    }
  })

  it('shows a request status change in Thai and hides internal ids', async () => {
    getAuditLogs.mockResolvedValue(page([entry({
      entityType: 'appointment_request',
      entityId: 'REQ-2026-00014',
      changes: { fields: ['status', 'appointmentId'], before: { status: 'pending' }, after: { status: 'confirmed', appointmentId: '80c40e82-9f83' } }
    })]))
    render(<AuditLogPage />)
    await screen.findByRole('table')
    expect(screen.getAllByText('สถานะ: รอการตรวจสอบ → ยืนยันแล้ว').length).toBeGreaterThan(0)
    expect(screen.queryByText(/80c40e82/)).toBeNull()
  })

  it('pages through results with keyboard-reachable buttons', async () => {
    getAuditLogs.mockImplementation(async ({ page: requested }) =>
      page([entry({ id: `p${requested}` })], { total: 30, page: requested, totalPages: 2 }))
    render(<AuditLogPage />)
    await screen.findByText('แสดง 1–25 จาก 30 รายการ')

    const previous = screen.getByRole('button', { name: 'หน้าก่อนหน้า' })
    expect(previous).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }))

    await screen.findByText('หน้า 2 จาก 2')
    expect(getAuditLogs).toHaveBeenLastCalledWith({ page: 2, limit: 25 })
    expect(screen.getByRole('button', { name: 'หน้าถัดไป' })).toBeDisabled()
  })

  it('shows an empty state', async () => {
    getAuditLogs.mockResolvedValue(page([]))
    render(<AuditLogPage />)
    expect(await screen.findByText('ไม่พบบันทึกที่ตรงกับเงื่อนไข')).toBeInTheDocument()
  })

  it('shows the (already localised) error and retries', async () => {
    getAuditLogs.mockRejectedValueOnce({ status: 403, code: 'ACCESS_DENIED', message: 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้', details: [] })
    getAuditLogs.mockResolvedValueOnce(page([entry()]))
    render(<AuditLogPage />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('ไม่สามารถโหลดบันทึกการใช้งานได้')
    expect(alert).toHaveTextContent('คุณไม่มีสิทธิ์เข้าถึงส่วนนี้')
    fireEvent.click(within(alert).getByRole('button', { name: i18n.t('errorNotice.retry') }))

    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})
