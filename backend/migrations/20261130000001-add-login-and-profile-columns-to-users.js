'use strict';

const { addColumnIfMissing, removeColumnIfExists } = require('./helpers/schema');

/** Columns the User model already used but no migration created. */
module.exports = {
    async up(queryInterface, Sequelize) {
        await addColumnIfMissing(queryInterface, 'Users', 'imagePath', {
            type: Sequelize.STRING(255),
            allowNull: true
        });
        await addColumnIfMissing(queryInterface, 'Users', 'failed_login_attempts', {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0
        });
        await addColumnIfMissing(queryInterface, 'Users', 'lock_until', {
            type: Sequelize.DATE,
            allowNull: true
        });
    },

    async down(queryInterface) {
        await removeColumnIfExists(queryInterface, 'Users', 'lock_until');
        await removeColumnIfExists(queryInterface, 'Users', 'failed_login_attempts');
        await removeColumnIfExists(queryInterface, 'Users', 'imagePath');
    }
};
