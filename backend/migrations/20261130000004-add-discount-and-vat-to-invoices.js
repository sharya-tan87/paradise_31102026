'use strict';

const { addColumnIfMissing, removeColumnIfExists } = require('./helpers/schema');

/** Columns the Invoice model already used but no migration created. */
module.exports = {
    async up(queryInterface, Sequelize) {
        await addColumnIfMissing(queryInterface, 'invoices', 'discount', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0.00
        });
        await addColumnIfMissing(queryInterface, 'invoices', 'vatIncluded', {
            type: Sequelize.BOOLEAN,
            allowNull: true,
            defaultValue: true
        });
    },

    async down(queryInterface) {
        await removeColumnIfExists(queryInterface, 'invoices', 'vatIncluded');
        await removeColumnIfExists(queryInterface, 'invoices', 'discount');
    }
};
