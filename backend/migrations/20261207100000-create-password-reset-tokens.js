'use strict';

const { addIndexIfMissing, addForeignKeyIfMissing } = require('./helpers/schema');

/**
 * Password reset tokens (models/PasswordResetToken.js) for
 * POST /api/auth/forgot-password and POST /api/auth/reset-password.
 *
 * Only the SHA-256 hex digest of the emailed token is stored (tokenHash,
 * unique), never the token itself. A token is single-use (usedAt) and short
 * lived (expiresAt). userId references Users ON DELETE CASCADE, so deleting a
 * user removes their tokens. Re-running is safe: the table, indexes and
 * foreign key are only created when missing.
 *
 * down drops the table (outstanding reset links stop working).
 */
const TABLE = 'password_reset_tokens';

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable(TABLE, {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
                allowNull: false
            },
            // Same type as Users.id (CHAR(36) BINARY) so the foreign key's collations match.
            userId: {
                type: Sequelize.UUID,
                allowNull: false
            },
            tokenHash: {
                type: Sequelize.CHAR(64),
                allowNull: false
            },
            expiresAt: {
                type: Sequelize.DATE,
                allowNull: false
            },
            usedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        await addIndexIfMissing(queryInterface, TABLE, ['tokenHash'], {
            unique: true,
            name: 'password_reset_tokens_token_hash_unique'
        });
        await addIndexIfMissing(queryInterface, TABLE, ['userId'], { name: 'password_reset_tokens_user_id' });
        await addIndexIfMissing(queryInterface, TABLE, ['expiresAt'], { name: 'password_reset_tokens_expires_at' });
        await addForeignKeyIfMissing(queryInterface, TABLE, {
            name: 'password_reset_tokens_user_id_fk',
            fields: ['userId'],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE'
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable(TABLE);
    }
};
