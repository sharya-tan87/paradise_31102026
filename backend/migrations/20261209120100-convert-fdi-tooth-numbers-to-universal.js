'use strict';

const { isUniversalTooth, isFdiTooth, fdiToUniversal } = require('../utils/toothNumbering');

/**
 * treatments.toothNumbers is defined as UNIVERSAL numbers (1-32): the form has always offered
 * 1-32 and the API rejects anything else. Rows written around the API (the QA demo seeder) hold
 * FDI two-digit codes instead (36, 47 ...). This migration rewrites those rows as Universal so
 * that every stored number means the same thing, whatever the clinic's display setting is.
 *
 * What is converted
 *  1. A row with at least one number outside 1-32, where EVERY number is a valid FDI permanent
 *     code: the whole row was written in FDI, so every number in it is converted
 *     ([36] -> [19], [14, 36] -> [5, 19]). Converting only the out-of-range numbers would leave a
 *     row that mixes the two systems.
 *  2. The three QA demo rows (fixed ids from seeders/20261208120000-seed-qa-demo-data.js) whose
 *     FDI value happens to be a valid Universal number too, and only while the row still holds
 *     exactly the value the seeder wrote.
 *
 * What is NOT touched
 *  - Rows whose numbers are all within 1-32: they are valid Universal and were entered through
 *    the 1-32 form. 11-18, 21-28, 31 and 32 are valid in both systems, so such a row cannot be told
 *    apart from an FDI one and must not be guessed at.
 *  - Rows with a number that is neither Universal nor FDI (e.g. 99, or a primary-tooth code such
 *    as 55): left as they are and counted in the log, for a person to review.
 *
 * Safe to run again: a converted row holds only 1-32 and no longer matches either rule.
 * `down` does nothing: afterwards a converted row cannot be told apart from one that was always
 * Universal, and converting everything back would corrupt the rows that were.
 */
const DEMO_ROWS = [
    // id, value the seeder wrote (FDI), Universal equivalent
    ['5eed0a00-de00-4000-8000-050000000004', [14], [5]], // upper right first premolar
    ['5eed0a00-de00-4000-8000-050000000005', [26], [14]], // upper left first molar
    ['5eed0a00-de00-4000-8000-050000000012', [15], [4]] // upper right second premolar
];

/** The column as an array of integers, or null when it is empty or not a plain list of integers. */
const parseTeeth = (raw) => {
    let value = raw;
    if (Buffer.isBuffer(value)) value = value.toString('utf8');
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value);
        } catch {
            return null;
        }
    }
    if (!Array.isArray(value) || value.length === 0) return null;
    const numbers = value.map((item) => (typeof item === 'string' && /^\d+$/.test(item.trim()) ? Number(item.trim()) : item));
    return numbers.every((number) => Number.isInteger(number)) ? numbers : null;
};

const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

/** Decides what to do with one row's numbers: { teeth } to rewrite it, { review: true }, or null. */
const planRow = (id, teeth) => {
    const demo = DEMO_ROWS.find(([demoId, original]) => demoId === id && sameList(original, teeth));
    if (demo) return { teeth: demo[2] };
    if (teeth.every(isUniversalTooth)) return null;
    if (!teeth.every(isFdiTooth)) return { review: true };
    return { teeth: [...new Set(teeth.map(fdiToUniversal))].sort((a, b) => a - b) };
};

module.exports = {
    planRow,
    parseTeeth,

    async up(queryInterface) {
        const { sequelize } = queryInterface;
        await sequelize.transaction(async (transaction) => {
            const [rows] = await sequelize.query(
                'SELECT `id`, `toothNumbers` FROM `treatments` WHERE `toothNumbers` IS NOT NULL FOR UPDATE',
                { transaction }
            );

            let converted = 0;
            const review = [];
            for (const row of rows) {
                const teeth = parseTeeth(row.toothNumbers);
                const plan = teeth && planRow(row.id, teeth);
                if (!plan) continue;
                if (plan.review) {
                    review.push(row.id);
                    continue;
                }
                // updated_at is kept: this is a correction of notation, not a clinical edit.
                await sequelize.query(
                    'UPDATE `treatments` SET `toothNumbers` = :teeth, `updated_at` = `updated_at` WHERE `id` = :id',
                    { replacements: { teeth: JSON.stringify(plan.teeth), id: row.id }, transaction }
                );
                converted += 1;
            }

            console.log(`[tooth numbering] ${rows.length} treatment row(s) checked, ${converted} converted from FDI to Universal.`);
            if (review.length > 0) {
                console.warn(`[tooth numbering] ${review.length} row(s) hold a number that is neither Universal (1-32) nor an FDI permanent tooth and were left unchanged. Treatment ids: ${review.join(', ')}`);
            }
        });
    },

    async down() {
        // Intentionally nothing: see the note above.
    }
};
