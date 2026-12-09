'use strict';

const { addIndexIfMissing, addForeignKeyIfMissing } = require('./helpers/schema');

/**
 * Audit trail (models/AuditLog.js): who did what, to which record, from where.
 *
 * actorId references Users ON DELETE SET NULL, so removing a user keeps their
 * history; actorUsername/actorRole are the snapshot taken at the time.
 * `changes` holds field names and non-sensitive before/after values only
 * (filtered by services/auditService.js). Re-running is safe: the table,
 * indexes and foreign key are only created when missing.
 *
 * down drops the table and with it the whole audit history.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('audit_logs', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
                allowNull: false
            },
            actorId: {
                type: Sequelize.UUID,
                allowNull: true
            },
            actorUsername: {
                type: Sequelize.STRING(50),
                allowNull: true
            },
            actorRole: {
                type: Sequelize.STRING(20),
                allowNull: true
            },
            action: {
                type: Sequelize.STRING(40),
                allowNull: false
            },
            entityType: {
                type: Sequelize.STRING(40),
                allowNull: false
            },
            entityId: {
                type: Sequelize.STRING(64),
                allowNull: true
            },
            changes: {
                type: Sequelize.JSON,
                allowNull: true
            },
            ipAddress: {
                type: Sequelize.STRING(45),
                allowNull: true
            },
            userAgent: {
                type: Sequelize.STRING(255),
                allowNull: true
            },
            // Millisecond precision keeps events of the same second in order.
            created_at: {
                type: Sequelize.DATE(3),
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)')
            }
        });

        await addIndexIfMissing(queryInterface, 'audit_logs', ['created_at'], { name: 'audit_logs_created_at' });
        await addIndexIfMissing(queryInterface, 'audit_logs', ['actorId', 'created_at'], { name: 'audit_logs_actor_created_at' });
        await addIndexIfMissing(queryInterface, 'audit_logs', ['entityType', 'entityId'], { name: 'audit_logs_entity' });
        await addIndexIfMissing(queryInterface, 'audit_logs', ['action', 'created_at'], { name: 'audit_logs_action_created_at' });
        await addForeignKeyIfMissing(queryInterface, 'audit_logs', {
            name: 'audit_logs_actor_id_fk',
            fields: ['actorId'],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL'
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('audit_logs');
    }
};
