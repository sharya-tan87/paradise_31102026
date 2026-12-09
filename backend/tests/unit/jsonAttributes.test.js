/**
 * JSON columns on MariaDB: the column is LONGTEXT and the mysql dialect hands the stored text back
 * as a string. models/index.js parses every JSON attribute on read so the API returns the same
 * arrays/objects on MariaDB (production) as on MySQL. No database connection is opened.
 */
const crypto = require('crypto');

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const { Treatment, Invoice, DentistProfile, AuditLog, sequelize } = require('../../models');

afterAll(() => sequelize.close());

/** An instance as the mysql dialect builds it from a MariaDB row (JSON as text). */
const fromMariaDbRow = (Model, values) => Model.build(values, { raw: true, isNewRecord: false });

describe('JSON attributes read back as strings (MariaDB)', () => {
    it('parses treatment procedureCodes and toothNumbers', () => {
        const treatment = fromMariaDbRow(Treatment, { id: 't1', procedureCodes: '["D0120","D1110"]', toothNumbers: '[14,15]' });
        expect(treatment.procedureCodes).toEqual(['D0120', 'D1110']);
        expect(treatment.toJSON().toothNumbers).toEqual([14, 15]);
    });

    it('parses invoice lineItems, including inside get({ plain: true })', () => {
        const invoice = fromMariaDbRow(Invoice, {
            id: 'i1', lineItems: '[{"treatmentId":"t1","description":"Exam","cost":500}]', totalAmount: '500.00', amountPaid: '0.00'
        });
        expect(invoice.get({ plain: true }).lineItems).toEqual([{ treatmentId: 't1', description: 'Exam', cost: 500 }]);
    });

    it('parses dentist profile objects and arrays', () => {
        const profile = fromMariaDbRow(DentistProfile, { id: 'p1', workingHours: '{"start":"10:00","end":"20:00"}', availableDays: '[0,2,3]' });
        expect(profile.workingHours).toEqual({ start: '10:00', end: '20:00' });
        expect(profile.availableDays).toEqual([0, 2, 3]);
    });

    it('leaves already-parsed values (MySQL) and invalid JSON text untouched', () => {
        expect(fromMariaDbRow(Treatment, { id: 't2', procedureCodes: ['D0120'] }).procedureCodes).toEqual(['D0120']);
        expect(fromMariaDbRow(Treatment, { id: 't3', procedureCodes: 'not json' }).procedureCodes).toBe('not json');
        expect(fromMariaDbRow(Treatment, { id: 't4', toothNumbers: null }).toothNumbers).toBeNull();
    });

    it('keeps writes as values (stringified by the dialect, not double-encoded)', () => {
        const treatment = Treatment.build({ procedureCodes: ['D0120'] });
        expect(treatment.getDataValue('procedureCodes')).toEqual(['D0120']);
    });

    it('does not replace a model\'s own JSON getter', () => {
        expect(AuditLog.rawAttributes.changes.get.name).not.toBe('getJsonAttribute');
    });
});
