const {
    TOOTH_NUMBERING_SYSTEMS, isUniversalTooth, isFdiTooth, universalToFdi, fdiToUniversal
} = require('../../utils/toothNumbering');

// Written out by hand (not computed), Universal 1..32 in order.
const FDI_BY_UNIVERSAL = [
    18, 17, 16, 15, 14, 13, 12, 11,
    21, 22, 23, 24, 25, 26, 27, 28,
    38, 37, 36, 35, 34, 33, 32, 31,
    41, 42, 43, 44, 45, 46, 47, 48
];
const PAIRS = FDI_BY_UNIVERSAL.map((fdi, index) => [index + 1, fdi]);

describe('tooth numbering conversion (permanent teeth)', () => {
    it('knows the two systems', () => {
        expect(TOOTH_NUMBERING_SYSTEMS).toEqual(['universal', 'fdi']);
    });

    it.each(PAIRS)('Universal %i is FDI %i, both ways', (universal, fdi) => {
        expect(universalToFdi(universal)).toBe(fdi);
        expect(fdiToUniversal(fdi)).toBe(universal);
    });

    it('covers 32 distinct teeth and round-trips every one', () => {
        expect(new Set(FDI_BY_UNIVERSAL).size).toBe(32);
        for (let universal = 1; universal <= 32; universal += 1) {
            expect(fdiToUniversal(universalToFdi(universal))).toBe(universal);
        }
    });

    it('accepts numeric strings (older rows store them)', () => {
        expect(universalToFdi('19')).toBe(36);
        expect(fdiToUniversal('36')).toBe(19);
    });

    it.each([0, 33, -1, 1.5, '', 'A', null, undefined, NaN, [], {}])('universalToFdi(%p) is null', (value) => {
        expect(universalToFdi(value)).toBeNull();
        expect(isUniversalTooth(value)).toBe(false);
    });

    it.each([0, 9, 10, 19, 20, 29, 30, 39, 40, 49, 51, 55, 85, 100, 36.5, 'x', null, undefined])('fdiToUniversal(%p) is null', (value) => {
        expect(fdiToUniversal(value)).toBeNull();
        expect(isFdiTooth(value)).toBe(false);
    });
});
