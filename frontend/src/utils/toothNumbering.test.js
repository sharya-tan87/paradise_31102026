import { describe, expect, it } from 'vitest'
import {
  TOOTH_CHART, TOOTH_NUMBERING_SYSTEMS, fdiToUniversal, fromDisplayTooth, isUniversalTooth, normalizeSystem,
  toDisplayTooth, universalToFdi,
} from './toothNumbering'

// Written out by hand (not computed), Universal 1..32 in order.
const FDI_BY_UNIVERSAL = [
  18, 17, 16, 15, 14, 13, 12, 11,
  21, 22, 23, 24, 25, 26, 27, 28,
  38, 37, 36, 35, 34, 33, 32, 31,
  41, 42, 43, 44, 45, 46, 47, 48,
]
const PAIRS = FDI_BY_UNIVERSAL.map((fdi, index) => [index + 1, fdi])

describe('Universal <-> FDI (permanent teeth)', () => {
  it.each(PAIRS)('Universal %i is FDI %i, both ways', (universal, fdi) => {
    expect(universalToFdi(universal)).toBe(fdi)
    expect(fdiToUniversal(fdi)).toBe(universal)
  })

  it('covers 32 distinct teeth and round-trips every one', () => {
    expect(new Set(FDI_BY_UNIVERSAL).size).toBe(32)
    for (let universal = 1; universal <= 32; universal += 1) {
      expect(fdiToUniversal(universalToFdi(universal))).toBe(universal)
    }
  })

  it('accepts the numeric strings the patient portal API sends', () => {
    expect(universalToFdi('19')).toBe(36)
    expect(fdiToUniversal('36')).toBe(19)
    expect(isUniversalTooth('32')).toBe(true)
  })

  it.each([0, 33, -1, 1.5, '', 'A', '1e1', null, undefined, NaN])('universalToFdi(%p) is null', (value) => {
    expect(universalToFdi(value)).toBeNull()
    expect(isUniversalTooth(value)).toBe(false)
  })

  it.each([0, 9, 10, 19, 20, 29, 30, 39, 40, 49, 51, 55, 85, 100, 36.5, 'x', null, undefined])('fdiToUniversal(%p) is null', (value) => {
    expect(fdiToUniversal(value)).toBeNull()
  })
})

describe('display and input conversion', () => {
  it('shows a stored number in the chosen system', () => {
    expect(toDisplayTooth(19, 'universal')).toBe(19)
    expect(toDisplayTooth(19, 'fdi')).toBe(36)
    expect(toDisplayTooth('19', 'fdi')).toBe(36)
  })

  it('stores what was entered in the chosen system as Universal', () => {
    expect(fromDisplayTooth(36, 'fdi')).toBe(19)
    expect(fromDisplayTooth(19, 'universal')).toBe(19)
    expect(fromDisplayTooth(36, 'universal')).toBeNull()
    expect(fromDisplayTooth(19, 'fdi')).toBeNull()
  })

  it.each(TOOTH_NUMBERING_SYSTEMS)('round-trips all 32 teeth in %s', (system) => {
    for (let stored = 1; stored <= 32; stored += 1) {
      expect(fromDisplayTooth(toDisplayTooth(stored, system), system)).toBe(stored)
    }
  })

  it('never shows a number for a stored value that is not a Universal tooth', () => {
    expect(toDisplayTooth(36, 'universal')).toBeNull()
    expect(toDisplayTooth(36, 'fdi')).toBeNull()
    expect(toDisplayTooth(0, 'fdi')).toBeNull()
  })

  it('treats an unknown system as Universal', () => {
    expect(normalizeSystem('palmer')).toBe('universal')
    expect(normalizeSystem(undefined)).toBe('universal')
    expect(toDisplayTooth(19, 'palmer')).toBe(19)
  })
})

describe('TOOTH_CHART', () => {
  const quadrant = (id) => TOOTH_CHART.flatMap((row) => row.quadrants).find((entry) => entry.id === id).teeth

  it('holds every tooth exactly once', () => {
    const all = TOOTH_CHART.flatMap((row) => row.quadrants).flatMap((entry) => entry.teeth)
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, index) => index + 1))
  })

  it('reads in mouth order in FDI: 18→11 | 21→28 over 48→41 | 31→38', () => {
    const fdi = (id) => quadrant(id).map((stored) => toDisplayTooth(stored, 'fdi'))
    expect(fdi('upperRight')).toEqual([18, 17, 16, 15, 14, 13, 12, 11])
    expect(fdi('upperLeft')).toEqual([21, 22, 23, 24, 25, 26, 27, 28])
    expect(fdi('lowerRight')).toEqual([48, 47, 46, 45, 44, 43, 42, 41])
    expect(fdi('lowerLeft')).toEqual([31, 32, 33, 34, 35, 36, 37, 38])
  })

  it('reads in mouth order in Universal: 1→16 over 32→17', () => {
    expect([...quadrant('upperRight'), ...quadrant('upperLeft')]).toEqual(Array.from({ length: 16 }, (_, index) => index + 1))
    expect([...quadrant('lowerRight'), ...quadrant('lowerLeft')]).toEqual(Array.from({ length: 16 }, (_, index) => 32 - index))
  })
})
