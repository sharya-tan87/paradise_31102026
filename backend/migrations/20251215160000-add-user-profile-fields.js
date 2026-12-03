'use strict';

const { addColumnIfMissing } = require('./helpers/schema');

module.exports = {
    up: async (queryInterface, Sequelize) => {
        // Add firstName column
        await addColumnIfMissing(queryInterface, 'Users', 'firstName', {
            type: Sequelize.STRING(100),
            allowNull: true
        });

        // Add lastName column
        await addColumnIfMissing(queryInterface, 'Users', 'lastName', {
            type: Sequelize.STRING(100),
            allowNull: true
        });

        // Add active column
        await addColumnIfMissing(queryInterface, 'Users', 'active', {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true
        });
    },

    down: async (queryInterface, Sequelize) => {
        await queryInterface.removeColumn('Users', 'firstName');
        await queryInterface.removeColumn('Users', 'lastName');
        await queryInterface.removeColumn('Users', 'active');
    }
};
