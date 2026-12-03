'use strict';

const { columnExists, removeColumnIfExists } = require('./helpers/schema');

/**
 * Cumulative amount received per invoice. Payment amounts were never stored
 * before, so only fully paid invoices can be backfilled (amountPaid =
 * totalAmount); partially paid ones start at 0. Zero-total invoices are paid.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        if (await columnExists(queryInterface, 'invoices', 'amountPaid')) return;

        await queryInterface.addColumn('invoices', 'amountPaid', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0.00
        });
        await queryInterface.sequelize.query(
            "UPDATE invoices SET amountPaid = totalAmount WHERE paymentStatus = 'paid'"
        );
        // Nothing to collect on a zero-total (fully discounted) invoice.
        await queryInterface.sequelize.query(
            "UPDATE invoices SET paymentStatus = 'paid' WHERE totalAmount = 0"
        );
    },

    async down(queryInterface) {
        await removeColumnIfExists(queryInterface, 'invoices', 'amountPaid');
    }
};
