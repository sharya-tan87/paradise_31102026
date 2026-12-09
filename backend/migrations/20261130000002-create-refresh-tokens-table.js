'use strict';

const { addIndexIfMissing, removeIndexesOn, removeForeignKeysOn } = require('./helpers/schema');

/**
 * Previously created only by sync(); createTable is CREATE TABLE IF NOT EXISTS,
 * so an existing table is kept and only missing indexes are added.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('refresh_tokens', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true,
                allowNull: false
            },
            userId: {
                type: Sequelize.UUID,
                allowNull: false
            },
            tokenHash: {
                type: Sequelize.STRING(64),
                allowNull: false
            },
            expiresAt: {
                type: Sequelize.DATE,
                allowNull: false
            },
            isRevoked: {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        // A sync()-built table: NULL revocation flags count as revoked, rows
        // with a duplicate hash are dropped so the hash can become unique, and
        // the userId foreign key is recreated with ON DELETE CASCADE.
        await queryInterface.sequelize.query('UPDATE refresh_tokens SET isRevoked = 1 WHERE isRevoked IS NULL');
        await queryInterface.changeColumn('refresh_tokens', 'isRevoked', {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false
        });
        await queryInterface.sequelize.query(
            'DELETE duplicate FROM refresh_tokens duplicate ' +
            'JOIN refresh_tokens kept ON duplicate.tokenHash = kept.tokenHash AND duplicate.id > kept.id'
        );
        await removeIndexesOn(queryInterface, 'refresh_tokens', ['tokenHash'], { nonUniqueOnly: true });
        await addIndexIfMissing(queryInterface, 'refresh_tokens', ['tokenHash'], {
            unique: true,
            name: 'refresh_tokens_token_hash_unique'
        });
        await addIndexIfMissing(queryInterface, 'refresh_tokens', ['userId']);
        await addIndexIfMissing(queryInterface, 'refresh_tokens', ['expiresAt']);
        await removeForeignKeysOn(queryInterface, 'refresh_tokens', 'userId');
        // A sync()-built table can hold userId as utf8mb4_unicode_ci while
        // Users.id is CHAR(36) BINARY (utf8mb4_bin); MySQL rejects a foreign
        // key across differing collations, so align the column type first.
        await queryInterface.changeColumn('refresh_tokens', 'userId', {
            type: Sequelize.UUID,
            allowNull: false
        });
        await queryInterface.addConstraint('refresh_tokens', {
            type: 'foreign key',
            name: 'refresh_tokens_user_id_fk',
            fields: ['userId'],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE'
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('refresh_tokens');
    }
};
