import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { PROCEDURES, stubProcedures } from '../test/procedureFixtures'
import useProcedures, { refreshProcedures, resetProceduresCache } from './useProcedures'

vi.mock('../services/api', () => ({
  getProcedures: vi.fn(),
  getStoredUser: vi.fn(),
}))

beforeEach(async () => {
  await i18n.changeLanguage('en')
  api.getStoredUser.mockReturnValue({ id: 'u1' })
  stubProcedures(api)
})
afterEach(() => vi.clearAllMocks())

describe('useProcedures', () => {
  it('shows a placeholder, never the raw code, until the list has loaded, then the names', async () => {
    const { result } = renderHook(() => useProcedures())
    expect(result.current.loading).toBe(true)
    expect(result.current.labelFor('D1110')).toBe('…')

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.labelFor('D1110')).toBe('Prophylaxis (Adult)')
    expect(result.current.priceFor('D0120')).toBe(550)
    // inactive procedures still resolve for old records but are not offered for new ones
    expect(result.current.labelFor('D2150')).toBe('Composite Filling - 1 Surface')
    expect(result.current.offered.map((procedure) => procedure.code)).toEqual(['D0120', 'D1110'])
  })

  it('follows the UI language', async () => {
    await i18n.changeLanguage('th')
    const { result } = renderHook(() => useProcedures())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.labelFor('D1110')).toBe('ขูดหินปูนและขัดฟัน (ผู้ใหญ่)')
    expect(result.current.patientLabelFor('D1110')).toBe('ขูดหินปูน')
  })

  it('makes one request for several consumers and reuses it', async () => {
    const first = renderHook(() => useProcedures())
    const second = renderHook(() => useProcedures())
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    renderHook(() => useProcedures())
    expect(api.getProcedures).toHaveBeenCalledTimes(1)
    expect(first.result.current.procedures).toHaveLength(3)
  })

  it('shows the code itself, and the error, when the list cannot be loaded', async () => {
    resetProceduresCache()
    api.getProcedures.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useProcedures())
    await waitFor(() => expect(result.current.error).toBe('offline'))
    expect(result.current.loading).toBe(false)
    expect(result.current.labelFor('D1110')).toBe('D1110')
  })

  it('refreshProcedures publishes a correction to mounted consumers', async () => {
    const { result } = renderHook(() => useProcedures())
    await waitFor(() => expect(result.current.loading).toBe(false))

    api.getProcedures.mockResolvedValue(PROCEDURES.map((procedure) => (procedure.code === 'D1110' ? { ...procedure, label: 'Scaling' } : procedure)))
    await act(async () => { await refreshProcedures() })

    expect(result.current.labelFor('D1110')).toBe('Scaling')
  })

  it('does not hand one user the previous user\'s list', async () => {
    const first = renderHook(() => useProcedures())
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    first.unmount()

    api.getStoredUser.mockReturnValue({ id: 'u2' })
    const second = renderHook(() => useProcedures())
    expect(second.result.current.loading).toBe(true)
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(api.getProcedures).toHaveBeenCalledTimes(2)
  })
})
