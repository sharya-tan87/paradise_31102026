const { Model, DataTypes } = require('sequelize');

/**
 * One stock movement of an inventory item: stock received ('in'), stock issued ('out') or a count
 * correction ('adjust'). The ledger is append-only: a movement is never changed or removed (rows go
 * only when their item is deleted, by the database's ON DELETE CASCADE).
 *
 * `quantity` is the signed change applied to the balance; `balanceAfter` is InventoryItem.quantity
 * right after the movement. Both are written by controllers/inventoryController.js inside the transaction
 * that locks the item row, so the latest movement's balanceAfter always equals the item's quantity.
 */
const MOVEMENT_TYPES = ['in', 'out', 'adjust'];
const PERFORMER_ATTRIBUTES = ['id', 'username', 'firstName', 'lastName'];

const rejectChange = () => {
    throw new Error('Inventory movements are append-only and cannot be changed or deleted');
};

module.exports = (sequelize) => {
    class InventoryMovement extends Model {
        static associate(models) {
            InventoryMovement.belongsTo(models.InventoryItem, { foreignKey: 'itemId', as: 'item', onDelete: 'CASCADE' });
            InventoryMovement.belongsTo(models.User, { foreignKey: 'performedBy', as: 'performer', onDelete: 'SET NULL' });
            models.InventoryItem.hasMany(InventoryMovement, { foreignKey: 'itemId', as: 'movements', onDelete: 'CASCADE' });
        }

        /** Include option for who recorded the movement (safe user fields only). */
        static performerInclude() {
            return { model: sequelize.models.User, as: 'performer', attributes: PERFORMER_ATTRIBUTES };
        }
    }

    InventoryMovement.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        itemId: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'InventoryItems',
                key: 'id'
            }
        },
        type: {
            type: DataTypes.ENUM(...MOVEMENT_TYPES),
            allowNull: false,
            validate: { isIn: [MOVEMENT_TYPES] }
        },
        quantity: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        balanceAfter: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: { min: 0 }
        },
        note: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        performedBy: {
            type: DataTypes.UUID,
            allowNull: true,
            references: {
                model: 'Users',
                key: 'id'
            }
        },
        created_at: DataTypes.DATE(3),
        updated_at: DataTypes.DATE(3)
    }, {
        sequelize,
        modelName: 'InventoryMovement',
        tableName: 'inventory_movements',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        hooks: {
            beforeUpdate: rejectChange,
            beforeBulkUpdate: rejectChange,
            beforeDestroy: rejectChange,
            beforeBulkDestroy: rejectChange
        }
    });

    InventoryMovement.TYPES = MOVEMENT_TYPES;

    return InventoryMovement;
};
