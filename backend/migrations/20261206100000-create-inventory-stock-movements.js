'use strict';

const { addIndexIfMissing, addForeignKeyIfMissing } = require('./helpers/schema');

const MOVEMENT_TYPES = ['in', 'out', 'adjust'];

/**
 * Stock movement ledger for inventory items: one row per stock-in, stock-out or count adjustment,
 * append-only. InventoryItems.quantity stays the stored current balance and is changed only by the
 * code that records a movement (inside the transaction that locks the item row).
 *
 *   quantity      signed change applied to the balance (+ for in, - for out, either for adjust)
 *   balanceAfter  the item's quantity right after this movement
 *
 * Backfill: every item that has stock and no movements gets ONE 'adjust' row for its whole current
 * quantity (the opening balance), dated when the item was created, with no performer. Re-running
 * only fills items that still have no rows.
 *
 * Deleting an item deletes its movements (ON DELETE CASCADE).
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('inventory_movements', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
                allowNull: false
            },
            itemId: {
                type: Sequelize.UUID,
                allowNull: false
            },
            type: {
                type: Sequelize.ENUM(...MOVEMENT_TYPES),
                allowNull: false
            },
            quantity: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            balanceAfter: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            note: {
                type: Sequelize.STRING(255),
                allowNull: true
            },
            performedBy: {
                type: Sequelize.UUID,
                allowNull: true
            },
            // Millisecond precision so movements recorded within the same second keep their order.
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

        await addIndexIfMissing(queryInterface, 'inventory_movements', ['itemId', 'created_at'], {
            name: 'inventory_movements_item_created'
        });
        await addForeignKeyIfMissing(queryInterface, 'inventory_movements', {
            name: 'inventory_movements_item_id_fk',
            fields: ['itemId'],
            references: { table: 'InventoryItems', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE'
        });
        await addForeignKeyIfMissing(queryInterface, 'inventory_movements', {
            name: 'inventory_movements_performed_by_fk',
            fields: ['performedBy'],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL'
        });

        await queryInterface.sequelize.query(
            'INSERT INTO inventory_movements (id, itemId, type, quantity, balanceAfter, note, performedBy, created_at, updated_at) ' +
            "SELECT UUID(), i.id, 'adjust', i.quantity, i.quantity, NULL, NULL, i.created_at, i.created_at " +
            'FROM InventoryItems i ' +
            'WHERE i.quantity > 0 AND NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.itemId = i.id)'
        );
    },

    async down(queryInterface) {
        await queryInterface.dropTable('inventory_movements');
    }
};
