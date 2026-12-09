'use strict';

const { columnExists, addColumnIfMissing, addIndexIfMissing } = require('./helpers/schema');

/**
 * Revoked access tokens, stored as SHA-256 hashes (never the raw JWT).
 *
 * A table left by sync() still has the raw `token` TEXT column: its rows are
 * converted in place (SHA2(token, 256) equals the hex SHA-256 the app
 * computes), duplicates and already-expired rows are dropped, and the raw
 * column is removed.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('token_blacklist', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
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
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        // Some older sync()-built tables used snake_case for the expiry column.
        if (
            await columnExists(queryInterface, 'token_blacklist', 'expires_at') &&
            !(await columnExists(queryInterface, 'token_blacklist', 'expiresAt'))
        ) {
            await queryInterface.renameColumn('token_blacklist', 'expires_at', 'expiresAt');
        }

        if (await columnExists(queryInterface, 'token_blacklist', 'token')) {
            await queryInterface.sequelize.query('DELETE FROM token_blacklist WHERE expiresAt < NOW()');
            await addColumnIfMissing(queryInterface, 'token_blacklist', 'tokenHash', {
                type: Sequelize.CHAR(64),
                allowNull: true
            });
            await queryInterface.sequelize.query('UPDATE token_blacklist SET tokenHash = SHA2(token, 256)');
            await queryInterface.sequelize.query(
                'DELETE duplicate FROM token_blacklist duplicate ' +
                'JOIN token_blacklist kept ON duplicate.tokenHash = kept.tokenHash AND duplicate.id > kept.id'
            );
            await queryInterface.changeColumn('token_blacklist', 'tokenHash', {
                type: Sequelize.CHAR(64),
                allowNull: false
            });
            await queryInterface.removeColumn('token_blacklist', 'token');
        }

        await addIndexIfMissing(queryInterface, 'token_blacklist', ['tokenHash'], {
            unique: true,
            name: 'token_blacklist_token_hash_unique'
        });
        await addIndexIfMissing(queryInterface, 'token_blacklist', ['expiresAt']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('token_blacklist');
    }
};
