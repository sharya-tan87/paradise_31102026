import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import useClinicSettings, {
  refreshClinicSettings, resetClinicSettingsCache, setClinicSettings, useToothNumbering,
} from './useClinicSettings'

vi.mock('../services/api', () => ({
  getClinicSettings: vi.fn(),
  getStoredUser: vi.fn(),
}))

beforeEach(async () => {
  await i18n.changeLanguage('en')
  resetClinicSettingsCache()
  api.getStoredUser.mockReturnValue({ id: 'u1' })
  api.getClinicSettings.mockResolvedValue({ toothNumbering: 'fdi' })
})
afterEach(() => vi.clearAllMocks())

describe('useClinicSettings', () => {
  it('loads the settings once for several consumers', async () => {
    const first = renderHook(() => useClinicSettings())
    const second = renderHook(() => useClinicSettings())
    expect(first.result.current.loading).toBe(true)
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(first.result.current.settings).toEqual({ toothNumbering: 'fdi' })
    expect(api.getClinicSettings).toHaveBeenCalledTimes(1)
  })

  it('falls back to Universal when the settings cannot be loaded', async () => {
    api.getClinicSettings.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useClinicSettings())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('offline')
    expect(result.current.settings.toothNumbering).toBe('universal')
  })

  it('falls back to Universal for a value it does not know', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'palmer' })
    const { result } = renderHook(() => useClinicSettings())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.settings.toothNumbering).toBe('universal')
  })

  it('never shows one user the settings cached for another', async () => {
    const first = renderHook(() => useClinicSettings())
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    first.unmount()

    api.getStoredUser.mockReturnValue({ id: 'u2' })
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'universal' })
    const second = renderHook(() => useClinicSettings())
    expect(second.result.current.loading).toBe(true)
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(second.result.current.settings.toothNumbering).toBe('universal')
    expect(api.getClinicSettings).toHaveBeenCalledTimes(2)
  })

  it('shows a saved change at once and re-reads on request', async () => {
    const { result } = renderHook(() => useClinicSettings())
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => setClinicSettings({ toothNumbering: 'universal' }))
    expect(result.current.settings.toothNumbering).toBe('universal')

    await act(() => refreshClinicSettings())
    expect(result.current.settings.toothNumbering).toBe('fdi')
  })
})

describe('useToothNumbering', () => {
  it('shows stored Universal numbers in FDI and names the system', async () => {
    const { result } = renderHook(() => useToothNumbering())
    expect(result.current.formatTeeth([19])).toBe('…')
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.system).toBe('fdi')
    expect(result.current.toothNumber(19)).toBe(36)
    expect(result.current.formatTeeth([19, 3])).toBe('16, 36 (FDI)')
    expect(result.current.formatTeeth(['19'])).toBe('36 (FDI)')
    expect(result.current.toothName(19)).toBe('Tooth 36 (FDI)')
    expect(result.current.formatTeeth([])).toBe('')
    expect(result.current.formatTeeth(null)).toBe('')
  })

  it('names the system in Universal too', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'universal' })
    const { result } = renderHook(() => useToothNumbering())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.formatTeeth([19, 3])).toBe('3, 19 (Universal)')
    expect(result.current.toothName(19)).toBe('Tooth 19 (Universal)')
  })

  it('flags a stored value that is not a tooth instead of converting it', async () => {
    const { result } = renderHook(() => useToothNumbering())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.formatTeeth([19, 36])).toBe('36 (FDI), 36 (unrecognised number)')
    expect(result.current.toothNumber(36)).toBeNull()
  })

  it('uses Thai labels in Thai', async () => {
    await i18n.changeLanguage('th')
    const { result } = renderHook(() => useToothNumbering())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.toothName(19)).toBe('ซี่ 36 (FDI)')
  })
})
