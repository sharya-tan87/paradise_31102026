'use strict';

/**
 * Clinic-wide settings that managers change in the app (Service Management > Settings), as a
 * small key/value table. The value is JSON text; which keys exist, their defaults and accepted
 * values live in services/clinicSettingsService.js.
 *
 * No row is inserted: a missing key means its default (toothNumbering = 'universal'), so nothing
 * changes on deploy.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        const tables = await queryInterface.showAllTables();
        const exists = tables.map((table) => (typeof table === 'string' ? table : table.tableName)).includes('clinic_settings');
        if (exists) return;

        await queryInterface.createTable('clinic_settings', {
            key: { type: Sequelize.STRING(64), primaryKey: true, allowNull: false },
            value: { type: Sequelize.TEXT, allowNull: false },
            updatedBy: {
                type: Sequelize.UUID,
                allowNull: true,
                references: { model: 'users', key: 'id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP')
            }
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('clinic_settings');
    }
};
