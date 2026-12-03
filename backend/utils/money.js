/**
 * Money helpers. All arithmetic is done in integer satang (1 baht = 100 satang) so no
 * floating-point error can reach the database or a response.
 *
 *   moneySchema, positiveMoneySchema   Joi schemas for a baht amount in a request body (see below)
 *   toSatang(value)           baht (number or decimal string, e.g. DECIMAL(10,2) from MySQL) -> integer satang
 *   toDecimalString(satang)   integer satang -> '1234.50' (what DECIMAL(10,2) columns and invoice JSON use)
 *   toBaht(satang)            integer satang -> number with at most 2 decimals (for reports/analytics JSON)
 *   applyRate(satang, rate)   satang x rate (e.g. 0.07), rounded half away from zero to whole satang
 *
 * toSatang expects amounts with at most 2 decimal places (request schemas enforce this with
 * Joi .precision(2); DECIMAL(10,2) columns guarantee it); anything finer is rounded to the satang.
 */
const Joi = require('joi');

const RATE_SCALE = 10000; // rates are applied in basis points so the multiplication stays integral
const MAX_DECIMAL_10_2 = 99999999.99;

/**
 * Joi schemas for a baht amount in a request body: a JSON number (strings are rejected, nothing is
 * rounded) with at most 2 decimal places, up to 99,999,999.99. moneySchema allows 0,
 * positiveMoneySchema does not.
 */
const amountSchema = Joi.number().strict().precision(2).max(MAX_DECIMAL_10_2);
const moneySchema = amountSchema.min(0);
const positiveMoneySchema = amountSchema.greater(0);

const assertSatang = (satang) => {
    if (!Number.isSafeInteger(satang)) {
        throw new TypeError(`Expected an integer amount of satang, received ${satang}`);
    }
};

const toSatang = (value) => {
    if (value === null || value === undefined || value === '') {
        return 0;
    }
    const baht = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(baht)) {
        throw new TypeError(`Not a monetary amount: ${value}`);
    }
    return Math.round(baht * 100);
};

const toDecimalString = (satang) => {
    assertSatang(satang);
    const sign = satang < 0 ? '-' : '';
    const abs = Math.abs(satang);
    return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
};

const toBaht = (satang) => {
    assertSatang(satang);
    return Number(toDecimalString(satang));
};

// Integer division rounding half away from zero.
const divideRounded = (numerator, denominator) => {
    const quotient = Math.floor((Math.abs(numerator) + denominator / 2) / denominator);
    return numerator < 0 ? -quotient : quotient;
};

const applyRate = (satang, rate) => {
    assertSatang(satang);
    if (!Number.isFinite(rate) || rate < 0) {
        throw new RangeError(`Invalid rate: ${rate}`);
    }
    return divideRounded(satang * Math.round(rate * RATE_SCALE), RATE_SCALE);
};

module.exports = {
    moneySchema,
    positiveMoneySchema,
    toSatang,
    toDecimalString,
    toBaht,
    applyRate
};
