'use strict';

const { addIndexIfMissing, addForeignKeyIfMissing } = require('./helpers/schema');

const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'promptpay'];
const AMOUNT_CHECK = 'payments_amount_positive';

async function checkConstraintExists(queryInterface, table, name) {
    const [rows] = await queryInterface.sequelize.query(
        'SELECT 1 FROM information_schema.TABLE_CONSTRAINTS ' +
        "WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = :table AND CONSTRAINT_NAME = :name AND CONSTRAINT_TYPE = 'CHECK'",
        { replacements: { table, name } }
    );
    return rows.length > 0;
}

/**
 * Payments ledger: one row per payment received, append-only. invoices.amountPaid stays as the
 * stored cumulative total and equals the sum of the invoice's payments.
 *
 * Backfill: before this table, only the cumulative amount and the latest payment's date and method
 * were stored, so every invoice that has received money and has no ledger rows gets ONE row for its
 * whole amountPaid, dated by its paymentDate (or its invoiceDate when that is missing), with its
 * paymentMethod when it is a known method and 'cash' otherwise, and no receiver. Re-running only
 * fills invoices that still have no rows.
 *
 * down drops the ledger; the invoices keep their cumulative amountPaid, so running up again
 * re-creates one backfilled row per paid invoice (the individual payments are lost).
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('payments', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
                allowNull: false
            },
            invoiceId: {
                type: Sequelize.UUID,
                allowNull: false
            },
            amount: {
                type: Sequelize.DECIMAL(10, 2),
                allowNull: false
            },
            paymentDate: {
                type: Sequelize.DATEONLY,
                allowNull: false
            },
            paymentMethod: {
                type: Sequelize.ENUM(...PAYMENT_METHODS),
                allowNull: false
            },
            receivedBy: {
                type: Sequelize.UUID,
                allowNull: true
            },
            // Millisecond precision so payments recorded within the same second keep their order.
            created_at: {
                type: Sequelize.DATE(3),
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)')
            },
            updated_at: {
                type: Sequelize.DATE(3),
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)')
            }
        });

        await addIndexIfMissing(queryInterface, 'payments', ['invoiceId']);
        await addIndexIfMissing(queryInterface, 'payments', ['paymentDate']);
        await addForeignKeyIfMissing(queryInterface, 'payments', {
            name: 'payments_invoice_id_fk',
            fields: ['invoiceId'],
            references: { table: 'invoices', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'RESTRICT'
        });
        await addForeignKeyIfMissing(queryInterface, 'payments', {
            name: 'payments_received_by_fk',
            fields: ['receivedBy'],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL'
        });
        if (!(await checkConstraintExists(queryInterface, 'payments', AMOUNT_CHECK))) {
            await queryInterface.addConstraint('payments', {
                type: 'check',
                name: AMOUNT_CHECK,
                fields: ['amount'],
                where: { amount: { [Sequelize.Op.gt]: 0 } }
            });
        }

        await queryInterface.sequelize.query(
            'INSERT INTO payments (id, invoiceId, amount, paymentDate, paymentMethod, receivedBy, created_at, updated_at) ' +
            'SELECT UUID(), i.id, i.amountPaid, COALESCE(i.paymentDate, i.invoiceDate), ' +
            'CASE WHEN LOWER(TRIM(i.paymentMethod)) IN (:methods) THEN LOWER(TRIM(i.paymentMethod)) ELSE :fallback END, ' +
            'NULL, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) ' +
            'FROM invoices i ' +
            'WHERE i.amountPaid > 0 AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoiceId = i.id)',
            { replacements: { methods: PAYMENT_METHODS, fallback: 'cash' } }
        );
    },

    async down(queryInterface) {
        await queryInterface.dropTable('payments');
    }
};
