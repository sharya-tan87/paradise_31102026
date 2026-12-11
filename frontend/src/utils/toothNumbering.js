/**
 * Tooth numbering for the 32 permanent teeth.
 *
 * The API and the database always hold UNIVERSAL numbers (1-32). The clinic setting
 * `toothNumbering` ('universal' | 'fdi', see useClinicSettings) only decides how a number is shown
 * and entered, so every screen converts with the functions below and nothing else:
 * showing -> toDisplayTooth, entering -> fromDisplayTooth.
 *
 *   Universal  1- 8  = FDI 18-11  (upper right, back to front)
 *   Universal  9-16  = FDI 21-28  (upper left,  front to back)
 *   Universal 17-24  = FDI 38-31  (lower left,  back to front)
 *   Universal 25-32  = FDI 41-48  (lower right, front to back)
 *
 * Primary (baby) teeth (Universal A-T, FDI 51-85) are not supported.
 * The server has the same table in backend/utils/toothNumbering.js.
 */
export const TOOTH_NUMBERING_SYSTEMS = ['universal', 'fdi'];
export const DEFAULT_TOOTH_NUMBERING = 'universal';

/** A known system, or the default for anything else (so a bad value can never pick a third behaviour). */
export const normalizeSystem = (system) => (TOOTH_NUMBERING_SYSTEMS.includes(system) ? system : DEFAULT_TOOTH_NUMBERING);

const toInteger = (value) => {
  const number = typeof value === 'string' && /^\d{1,2}$/.test(value.trim()) ? Number(value.trim()) : value;
  return Number.isInteger(number) ? number : null;
};

export const isUniversalTooth = (value) => {
  const number = toInteger(value);
  return number !== null && number >= 1 && number <= 32;
};

/** Universal 1-32 -> FDI 11-48; null for anything else. */
export const universalToFdi = (value) => {
  const number = toInteger(value);
  if (!isUniversalTooth(number)) return null;
  if (number <= 8) return 19 - number; // 1-8   -> 18-11
  if (number <= 16) return number + 12; // 9-16  -> 21-28
  if (number <= 24) return 55 - number; // 17-24 -> 38-31
  return number + 16; // 25-32 -> 41-48
};

/** FDI 11-18, 21-28, 31-38, 41-48 -> Universal 1-32; null for anything else. */
export const fdiToUniversal = (value) => {
  const number = toInteger(value);
  if (number === null) return null;
  const quadrant = Math.floor(number / 10);
  const position = number % 10;
  if (position < 1 || position > 8) return null;
  if (quadrant === 1) return 9 - position;
  if (quadrant === 2) return 8 + position;
  if (quadrant === 3) return 25 - position;
  if (quadrant === 4) return 24 + position;
  return null;
};

/** The number to SHOW for a stored (Universal) tooth; null when the stored value is not a tooth. */
export const toDisplayTooth = (stored, system) => {
  if (!isUniversalTooth(stored)) return null;
  return normalizeSystem(system) === 'fdi' ? universalToFdi(stored) : toInteger(stored);
};

/** The (Universal) number to STORE for a number typed or picked in `system`; null when invalid. */
export const fromDisplayTooth = (shown, system) => {
  if (normalizeSystem(system) === 'fdi') return fdiToUniversal(shown);
  return isUniversalTooth(shown) ? toInteger(shown) : null;
};

const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, index) => (from < to ? from + index : from - index));

/**
 * The mouth as a dentist looks at the patient: the patient's right is on the viewer's left.
 * Stored (Universal) numbers, left to right in each quadrant. The same picture serves both
 * systems; only the labels differ:
 *
 *   upper right  1 ->  8 (FDI 18 -> 11) | upper left   9 -> 16 (FDI 21 -> 28)
 *   lower right 32 -> 25 (FDI 48 -> 41) | lower left  24 -> 17 (FDI 31 -> 38)
 */
export const TOOTH_CHART = [
  { arch: 'upper', quadrants: [{ id: 'upperRight', teeth: range(1, 8) }, { id: 'upperLeft', teeth: range(9, 16) }] },
  { arch: 'lower', quadrants: [{ id: 'lowerRight', teeth: range(32, 25) }, { id: 'lowerLeft', teeth: range(24, 17) }] },
];
