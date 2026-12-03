const crypto = require('crypto');

// The PHI encryption key is validated when the models load; these tests never touch the database.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const { Payment, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const validPayment = (overrides = {}) => ({
    invoiceId: crypto.randomUUID(),
    amount: '500.00',
    paymentDate: '2026-11-30',
    paymentMethod: 'cash',
    ...overrides
});

describe('Payment model', () => {
    it('accepts a valid payment', async () => {
        await expect(Payment.build(validPayment()).validate()).resolves.toBeDefined();
    });

    it.each(['0.00', '-1.00'])('rejects amount %p', async (amount) => {
        await expect(Payment.build(validPayment({ amount })).validate()).rejects.toThrow('amount must be greater than 0');
    });

    it('rejects an unknown payment method', async () => {
        await expect(Payment.build(validPayment({ paymentMethod: 'cheque' })).validate()).rejects.toThrow();
    });

    it('is append-only: updates and deletes are refused before reaching the database', async () => {
        const stored = Payment.build({ id: crypto.randomUUID(), ...validPayment() }, { isNewRecord: false });
        await expect(stored.update({ amount: '1.00' })).rejects.toThrow('append-only');
        await expect(stored.destroy()).rejects.toThrow('append-only');
        await expect(Payment.update({ amount: '1.00' }, { where: {} })).rejects.toThrow('append-only');
        await expect(Payment.destroy({ where: {} })).rejects.toThrow('append-only');
    });
});
