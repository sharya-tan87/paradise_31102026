import { describe, expect, it } from 'vitest'
import {
  findProcedure, getPatientProcedureLabel, getProcedureLabel, getProcedurePrice,
} from './procedureCodes'
import { PROCEDURES } from '../test/procedureFixtures'

// The helpers read whatever list the clinic maintains; nothing about procedures is built into the app.
describe('procedure helpers', () => {
  it('finds a procedure regardless of case and surrounding spaces', () => {
    expect(findProcedure(PROCEDURES, ' d1110 ')?.label).toBe('Prophylaxis (Adult)')
    expect(findProcedure(PROCEDURES, 'X9999')).toBeUndefined()
    expect(findProcedure(PROCEDURES, null)).toBeUndefined()
    expect(findProcedure(undefined, 'D1110')).toBeUndefined()
  })

  it('getProcedureLabel returns the clinical name in the requested language', () => {
    expect(getProcedureLabel(PROCEDURES, 'D1110', 'en')).toBe('Prophylaxis (Adult)')
    expect(getProcedureLabel(PROCEDURES, 'D1110')).toBe('Prophylaxis (Adult)')
    expect(getProcedureLabel(PROCEDURES, 'D1110', 'th')).toBe('ขูดหินปูนและขัดฟัน (ผู้ใหญ่)')
    expect(getProcedureLabel(PROCEDURES, 'D1110', 'th-TH')).toBe('ขูดหินปูนและขัดฟัน (ผู้ใหญ่)')
  })

  it('falls back to the English name when a Thai name has not been entered', () => {
    expect(getProcedureLabel(PROCEDURES, 'D2150', 'th')).toBe('Composite Filling - 1 Surface')
    expect(getPatientProcedureLabel(PROCEDURES, 'D2150', 'th')).toBe('Composite Filling - 1 Surface')
    expect(getPatientProcedureLabel(PROCEDURES, 'D2150', 'en')).toBe('Composite Filling - 1 Surface')
  })

  it('getPatientProcedureLabel returns the plain-language name in the requested language', () => {
    expect(getPatientProcedureLabel(PROCEDURES, 'D1110', 'en')).toBe('Scale and clean')
    expect(getPatientProcedureLabel(PROCEDURES, 'D1110', 'th')).toBe('ขูดหินปูน')
  })

  it('falls back to the code itself for an unknown code or an empty list', () => {
    expect(getProcedureLabel(PROCEDURES, 'X9999', 'th')).toBe('X9999')
    expect(getPatientProcedureLabel(PROCEDURES, 'X9999', 'en')).toBe('X9999')
    expect(getPatientProcedureLabel(PROCEDURES, undefined, 'en')).toBe('')
    expect(getProcedureLabel([], 'D1110')).toBe('D1110')
  })

  it('getProcedurePrice reads the list price and is 0 for an unknown code', () => {
    expect(getProcedurePrice(PROCEDURES, 'D0120')).toBe(550)
    expect(getProcedurePrice(PROCEDURES, 'X9999')).toBe(0)
  })
})
