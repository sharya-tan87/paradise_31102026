import { describe, expect, it } from 'vitest'
import { formatCount, formatMonthLabel } from './format'

describe('formatMonthLabel', () => {
  it('localizes the API month label "Dec 26" into Thai (Buddhist year)', () => {
    expect(formatMonthLabel('Dec 26', 'th')).toBe('ธ.ค. 69')
  })

  it('keeps an English short label in English', () => {
    expect(formatMonthLabel('Dec 26', 'en')).toBe('Dec 26')
  })

  it('accepts YYYY-MM and four-digit-year labels', () => {
    expect(formatMonthLabel('2026-01', 'th')).toBe('ม.ค. 69')
    expect(formatMonthLabel('Jan 2026', 'en')).toBe('Jan 26')
  })

  it('returns anything it cannot parse unchanged', () => {
    expect(formatMonthLabel('Q4', 'th')).toBe('Q4')
    expect(formatMonthLabel('Foo 26', 'th')).toBe('Foo 26')
    expect(formatMonthLabel(undefined, 'th')).toBe('')
  })
})

describe('formatCount', () => {
  it('groups digits and treats invalid values as 0', () => {
    expect(formatCount(12345, 'th')).toBe('12,345')
    expect(formatCount(undefined, 'en')).toBe('0')
    expect(formatCount('abc', 'en')).toBe('0')
  })
})
