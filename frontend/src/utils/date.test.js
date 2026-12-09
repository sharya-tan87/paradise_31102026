import { afterEach, describe, expect, it, vi } from 'vitest'
import { clinicNow, toClinicDateString, toLocalDateString, todayLocal } from './date'

describe('toLocalDateString', () => {
  it('formats the local calendar date as YYYY-MM-DD with zero padding', () => {
    expect(toLocalDateString(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(toLocalDateString(new Date(2026, 11, 31))).toBe('2026-12-31')
  })

  it('keeps the local date just after midnight instead of shifting to the UTC date', () => {
    // Tests run in Asia/Bangkok (UTC+7, see vite.config.js): toISOString() of
    // this moment is 2026-12-04, the bug this helper exists to avoid.
    const justAfterMidnight = new Date(2026, 11, 5, 0, 30)
    expect(justAfterMidnight.toISOString().slice(0, 10)).toBe('2026-12-04')
    expect(toLocalDateString(justAfterMidnight)).toBe('2026-12-05')
  })
})

describe('todayLocal', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the current local date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 1, 28, 23, 59))

    expect(todayLocal()).toBe('2026-02-28')
  })
})

describe('clinic (Thailand) time', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  // 18:30 UTC on 9 Dec is 01:30 on 10 Dec in Thailand, whatever the device says
  const instant = new Date('2026-12-09T18:30:00Z')

  it('gives the Thailand calendar date of an instant', () => {
    expect(toClinicDateString(instant)).toBe('2026-12-10')
  })

  it('gives the Thailand wall clock as Date fields', () => {
    const now = clinicNow(instant)
    expect([now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()])
      .toEqual([2026, 11, 10, 1, 30])
  })

  it('todayLocal is the Thailand date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(instant)
    expect(todayLocal()).toBe('2026-12-10')
  })
})
