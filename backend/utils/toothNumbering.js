/**
 * Tooth numbering for the 32 permanent teeth.
 *
 * The database and the API always hold UNIVERSAL numbers (1-32). The clinic setting
 * `toothNumbering` (services/clinicSettingsService.js) only decides how the screens show and
 * accept them, so changing the setting never changes what a stored record means.
 *
 *   Universal  1- 8  = FDI 18-11  (upper right, back to front)
 *   Universal  9-16  = FDI 21-28  (upper left,  front to back)
 *   Universal 17-24  = FDI 38-31  (lower left,  back to front)
 *   Universal 25-32  = FDI 41-48  (lower right, front to back)
 *
 * Primary (baby) teeth (Universal A-T, FDI 51-85) are not supported.
 * The frontend has the same table in frontend/src/utils/toothNumbering.js.
 */
const TOOTH_NUMBERING_SYSTEMS = Object.freeze(['universal', 'fdi']);

const toInteger = (value) => {
    const number = typeof value === 'string' && /^\d{1,2}$/.test(value.trim()) ? Number(value.trim()) : value;
    return Number.isInteger(number) ? number : null;
};

const isUniversalTooth = (value) => {
    const number = toInteger(value);
    return number !== null && number >= 1 && number <= 32;
};

/** Universal 1-32 -> FDI 11-48; null for anything else. */
const universalToFdi = (value) => {
    const number = toInteger(value);
    if (!isUniversalTooth(number)) return null;
    if (number <= 8) return 19 - number; // 1-8   -> 18-11
    if (number <= 16) return number + 12; // 9-16  -> 21-28
    if (number <= 24) return 55 - number; // 17-24 -> 38-31
    return number + 16; // 25-32 -> 41-48
};

/** FDI 11-18, 21-28, 31-38, 41-48 -> Universal 1-32; null for anything else. */
const fdiToUniversal = (value) => {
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

const isFdiTooth = (value) => fdiToUniversal(value) !== null;

module.exports = {
    TOOTH_NUMBERING_SYSTEMS,
    isUniversalTooth,
    isFdiTooth,
    universalToFdi,
    fdiToUniversal
};
