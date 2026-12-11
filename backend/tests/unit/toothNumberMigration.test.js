const { planRow, parseTeeth } = require('../../migrations/20261209120100-convert-fdi-tooth-numbers-to-universal');

const OTHER_ID = '11111111-1111-4111-8111-111111111111';
const DEMO_UPPER_RIGHT_PREMOLAR = '5eed0a00-de00-4000-8000-050000000004';

describe('FDI -> Universal tooth number migration plan', () => {
    it('converts a row that can only be FDI, every number in it', () => {
        expect(planRow(OTHER_ID, [36])).toEqual({ teeth: [19] });
        expect(planRow(OTHER_ID, [47])).toEqual({ teeth: [31] });
        // 14 alone is ambiguous, but next to 36 the row was clearly written in FDI
        expect(planRow(OTHER_ID, [14, 36])).toEqual({ teeth: [5, 19] });
    });

    it.each([[[14]], [[3, 14]], [[8, 24]], [[1]], [[32]], [[11, 21, 31]]])('leaves %j alone: valid Universal, cannot be told from FDI', (teeth) => {
        expect(planRow(OTHER_ID, teeth)).toBeNull();
    });

    it.each([[[99]], [[36, 99]], [[55]], [[0]], [[40]]])('flags %j for review instead of guessing', (teeth) => {
        expect(planRow(OTHER_ID, teeth)).toEqual({ review: true });
    });

    it('fixes a known demo row only while it holds the value the seeder wrote', () => {
        expect(planRow(DEMO_UPPER_RIGHT_PREMOLAR, [14])).toEqual({ teeth: [5] });
        expect(planRow(DEMO_UPPER_RIGHT_PREMOLAR, [5])).toBeNull(); // already converted: running again changes nothing
        expect(planRow(DEMO_UPPER_RIGHT_PREMOLAR, [3])).toBeNull(); // edited since
    });

    it('is a no-op on its own output', () => {
        [[36], [14, 36], [48, 18, 28, 38]].forEach((teeth) => {
            expect(planRow(OTHER_ID, planRow(OTHER_ID, teeth).teeth)).toBeNull();
        });
    });

    it('reads the column however the driver returns it', () => {
        expect(parseTeeth('[36, "47"]')).toEqual([36, 47]);
        expect(parseTeeth([14, '15'])).toEqual([14, 15]);
        expect(parseTeeth(Buffer.from('[36]'))).toEqual([36]);
        expect(parseTeeth('[]')).toBeNull();
        expect(parseTeeth(null)).toBeNull();
        expect(parseTeeth('not json')).toBeNull();
        expect(parseTeeth('["A"]')).toBeNull();
        expect(parseTeeth('{"a":1}')).toBeNull();
    });
});
