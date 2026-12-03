const { Model, DataTypes, QueryTypes } = require('sequelize');
const { clinic } = require('../config/business');

const yearFormatter = new Intl.DateTimeFormat('en-US', { timeZone: clinic.timezone, year: 'numeric' });

/**
 * Named counters for human-readable document numbers (HN, invoice and request
 * numbers).
 *
 * Each call is a single atomic statement: the row lock taken by the upsert
 * serialises concurrent callers, and LAST_INSERT_ID(expr) hands the new value
 * back on the same statement, so no two callers can receive the same number.
 * Called inside the transaction that creates the numbered record, a rollback
 * also returns the number (no gaps); outside one, a failed create leaves a gap.
 */
module.exports = (sequelize) => {
    class SequenceCounter extends Model {
        /**
         * @param {string} name - Counter name, e.g. 'patient_hn'
         * @param {{ transaction?: import('sequelize').Transaction }} [options]
         * @returns {Promise<number>} The next value, starting at 1
         */
        static async next(name, { transaction } = {}) {
            // For INSERT queries Sequelize resolves to [insertId, affectedRows]; insertId is the LAST_INSERT_ID value.
            const [value] = await sequelize.query(
                'INSERT INTO sequence_counters (name, value) VALUES (:name, LAST_INSERT_ID(1)) ' +
                'ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)',
                { replacements: { name }, transaction, type: QueryTypes.INSERT }
            );
            if (!Number.isInteger(value) || value < 1) {
                throw new Error(`Sequence counter "${name}" returned an invalid value`);
            }
            return value;
        }

        /**
         * Yearly counter keyed by the current year in the clinic's timezone.
         * @param {string} prefix - e.g. 'invoice' -> counter 'invoice:2026'
         * @param {{ transaction?: import('sequelize').Transaction }} [options]
         * @returns {Promise<{ year: string, value: number }>}
         */
        static async nextForCurrentYear(prefix, options = {}) {
            const year = yearFormatter.format(new Date());
            const value = await SequenceCounter.next(`${prefix}:${year}`, options);
            return { year, value };
        }
    }

    SequenceCounter.init({
        name: {
            type: DataTypes.STRING(64),
            primaryKey: true
        },
        value: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        }
    }, {
        sequelize,
        modelName: 'SequenceCounter',
        tableName: 'sequence_counters',
        timestamps: false
    });

    return SequenceCounter;
};
