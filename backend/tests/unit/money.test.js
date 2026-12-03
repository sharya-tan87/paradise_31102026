const { moneySchema, positiveMoneySchema, toSatang, toDecimalString, toBaht, applyRate } = require('../../utils/money');

describe('toSatang', () => {
    it.each([
        [0, 0],
        [1, 100],
        [1319.77, 131977],
        ['1319.77', 131977],
        ['0.10', 10],
        [0.1 + 0.2, 30],
        ['99999999.99', 9999999999],
        [null, 0],
        [undefined, 0],
        ['', 0]
    ])('converts %p to %p satang', (input, expected) => {
        expect(toSatang(input)).toBe(expected);
    });

    it('rejects values that are not amounts', () => {
        expect(() => toSatang('abc')).toThrow(TypeError);
        expect(() => toSatang(Infinity)).toThrow(TypeError);
    });
});

describe('toDecimalString / toBaht', () => {
    it.each([
        [0, '0.00'],
        [5, '0.05'],
        [131977, '1319.77'],
        [100000, '1000.00'],
        [-50, '-0.50'],
        [-123456, '-1234.56']
    ])('formats %p satang as %p', (satang, expected) => {
        expect(toDecimalString(satang)).toBe(expected);
        expect(toBaht(satang)).toBe(Number(expected));
    });

    it('refuses fractional satang', () => {
        expect(() => toDecimalString(1.5)).toThrow(TypeError);
    });
});

describe('applyRate', () => {
    it('adds 7% VAT exactly', () => {
        expect(applyRate(100000, 0.07)).toBe(7000);
        expect(applyRate(123411, 0.07)).toBe(8639); // 8638.77 -> 8639
    });

    it('rounds half away from zero', () => {
        expect(applyRate(50, 0.07)).toBe(4); // 3.5
        expect(applyRate(150, 0.07)).toBe(11); // 10.5
        expect(applyRate(-50, 0.07)).toBe(-4);
    });

    it('keeps invoice totals free of floating-point error', () => {
        const subtotal = toSatang(1233.43);
        const total = subtotal + applyRate(subtotal, 0.07);
        expect(toDecimalString(total)).toBe('1319.77');
    });

    it('rejects invalid rates', () => {
        expect(() => applyRate(100, -0.01)).toThrow(RangeError);
        expect(() => applyRate(100, NaN)).toThrow(RangeError);
    });
});

describe('moneySchema', () => {
    const check = (value) => moneySchema.validate(value).error?.details[0].type;

    it('accepts numbers with up to 2 decimals', () => {
        expect(check(0)).toBeUndefined();
        expect(check(1234.5)).toBeUndefined();
        expect(check(99999999.99)).toBeUndefined();
    });

    it('rejects strings, negatives, extra precision and overflow', () => {
        expect(check('100')).toBe('number.base');
        expect(check(-1)).toBe('number.min');
        expect(check(1.234)).toBe('number.precision');
        expect(check(100000000)).toBe('number.max');
    });
});

describe('positiveMoneySchema', () => {
    it('rejects zero and negatives with a single error', () => {
        expect(positiveMoneySchema.validate(0).error.details).toHaveLength(1);
        expect(positiveMoneySchema.validate(-5, { abortEarly: false }).error.details).toHaveLength(1);
        expect(positiveMoneySchema.validate(0.01).error).toBeUndefined();
    });
});
