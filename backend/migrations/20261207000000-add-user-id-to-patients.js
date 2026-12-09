'use strict';

const {
    addColumnIfMissing,
    removeColumnIfExists,
    addIndexIfMissing,
    removeIndexesOn,
    addForeignKeyIfMissing,
    removeForeignKeysOn
} = require('./helpers/schema');

/**
 * Patient portal: links a patient record to the `patient`-role login that may
 * see it (models/Patient.js userId, set by staff through PATCH /api/patients/:hn).
 *
 * Nullable (most patients have no portal account) and UNIQUE (one record per
 * login; MariaDB allows any number of NULLs in a unique index). The foreign key
 * is ON DELETE SET NULL so removing a user only unlinks the record. Re-running
 * is safe: the column, index and key are only added when missing.
 *
 * Databases once built by `sequelize.sync({ alter: true })` carry dozens of
 * identical UNIQUE indexes on `hn` (hn, hn_2, ... hn_60), which leaves no room
 * under MariaDB's 64-index limit. Before adding its own index, up drops those
 * duplicates and keeps exactly one unique index on `hn` (the one the
 * appointments/treatments/invoices foreign keys use). No data is touched and
 * down does not recreate them.
 *
 * down removes the key, index and column, dropping every link.
 */
const TABLE = 'patients';
const COLUMN = 'userId';
const INDEX_NAME = 'patients_user_id_unique';
const FK_NAME = 'patients_user_id_fk';

/** Drops all but one of the identical single-column UNIQUE indexes on `column`. */
async function dropDuplicateUniqueIndexes(queryInterface, table, column) {
    const indexes = await queryInterface.showIndex(table);
    const uniqueOnColumn = indexes.filter((index) =>
        index.unique && !index.primary
        && index.fields.length === 1 && index.fields[0].attribute === column);
    if (uniqueOnColumn.length <= 1) return;

    // Keep the plainly named one (`hn`) if present, otherwise the first.
    const keep = uniqueOnColumn.find((index) => index.name === column) || uniqueOnColumn[0];
    for (const index of uniqueOnColumn) {
        if (index.name !== keep.name) {
            await queryInterface.removeIndex(table, index.name);
        }
    }
}

module.exports = {
    async up(queryInterface, Sequelize) {
        await dropDuplicateUniqueIndexes(queryInterface, TABLE, 'hn');
        await addColumnIfMissing(queryInterface, TABLE, COLUMN, {
            type: Sequelize.UUID,
            allowNull: true
        });
        await addIndexIfMissing(queryInterface, TABLE, [COLUMN], { name: INDEX_NAME, unique: true });
        await addForeignKeyIfMissing(queryInterface, TABLE, {
            name: FK_NAME,
            fields: [COLUMN],
            references: { table: 'Users', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL'
        });
    },

    async down(queryInterface) {
        await removeForeignKeysOn(queryInterface, TABLE, COLUMN);
        await removeIndexesOn(queryInterface, TABLE, [COLUMN]);
        await removeColumnIfExists(queryInterface, TABLE, COLUMN);
    }
};
