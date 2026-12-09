import { describe, expect, it } from 'vitest'
import { getReadingMinutes } from './blogUtils'

const paragraph = (text) => ({ type: 'paragraph', content: [text] })

describe('getReadingMinutes', () => {
  it('counts Thai by characters (900 per minute), ignoring whitespace', () => {
    expect(getReadingMinutes([paragraph('ก'.repeat(900))], 'th')).toBe(1)
    expect(getReadingMinutes([paragraph(`${'ก'.repeat(500)} ${'ข'.repeat(401)}`)], 'th')).toBe(2)
    expect(getReadingMinutes([paragraph('ก'.repeat(901))])).toBe(2)
  })

  it('counts English by words (200 per minute)', () => {
    const words = (count) => Array.from({ length: count }, () => 'tooth').join(' ')
    expect(getReadingMinutes([paragraph(words(200))], 'en')).toBe(1)
    expect(getReadingMinutes([paragraph(words(150)), { type: 'list', items: [[words(51)]] }], 'en')).toBe(2)
  })

  it('never returns less than one minute', () => {
    expect(getReadingMinutes([], 'en')).toBe(1)
    expect(getReadingMinutes(undefined, 'th')).toBe(1)
  })
})
