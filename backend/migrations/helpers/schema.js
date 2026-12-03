'use strict';

/**
 * Idempotent schema operations for migrations.
 *
 * Databases exist that were (partly) built by the old `sequelize.sync()` at
 * server start instead of by these migrations, so a table, column or index a
 * migration creates may already be there. Each helper checks first and only
 * acts when needed. (This folder is not scanned by sequelize-cli: only files
 * directly inside migrations/ are migrations.)
 */

async function columnExists(queryInterface, table, column) {
    const description = await queryInterface.describeTable(table);
    return Object.prototype.hasOwnProperty.call(description, column);
}

async function addColumnIfMissing(queryInterface, table, column, definition) {
    if (!(await columnExists(queryInterface, table, column))) {
        await queryInterface.addColumn(table, column, definition);
    }
}

async function removeColumnIfExists(queryInterface, table, column) {
    if (await columnExists(queryInterface, table, column)) {
        await queryInterface.removeColumn(table, column);
    }
}

async function findIndex(queryInterface, table, { name, fields, unique }) {
    const indexes = await queryInterface.showIndex(table);
    return indexes.find((index) => {
        if (name && index.name === name) return true;
        const columns = index.fields.map((field) => field.attribute);
        const sameColumns = columns.length === fields.length && columns.every((column, i) => column === fields[i]);
        return sameColumns && (!unique || index.unique);
    });
}

/**
 * Adds the index unless one with the same name, or an equivalent one (same
 * columns in the same order, unique if uniqueness is requested), exists.
 */
async function addIndexIfMissing(queryInterface, table, fields, options = {}) {
    const existing = await findIndex(queryInterface, table, { name: options.name, fields, unique: options.unique });
    if (!existing) {
        await queryInterface.addIndex(table, fields, options);
    }
}

/**
 * Removes every index whose columns are exactly `fields`, whatever it was
 * named by a migration or by sync(). With `nonUniqueOnly`, unique indexes are kept.
 */
async function removeIndexesOn(queryInterface, table, fields, { nonUniqueOnly = false } = {}) {
    const indexes = await queryInterface.showIndex(table);
    const matching = indexes.filter((index) => {
        const columns = index.fields.map((field) => field.attribute);
        const sameColumns = columns.length === fields.length && columns.every((column, i) => column === fields[i]);
        return sameColumns && !index.primary && !(nonUniqueOnly && index.unique);
    });
    for (const index of matching) {
        await queryInterface.removeIndex(table, index.name);
    }
}

async function foreignKeyExists(queryInterface, table, constraintName) {
    const references = await queryInterface.getForeignKeyReferencesForTable(table);
    return references.some((reference) => reference.constraintName === constraintName);
}

async function addForeignKeyIfMissing(queryInterface, table, options) {
    if (!(await foreignKeyExists(queryInterface, table, options.name))) {
        await queryInterface.addConstraint(table, { type: 'foreign key', ...options });
    }
}

/**
 * Drops every foreign key on `column` (whatever it was named).
 */
async function removeForeignKeysOn(queryInterface, table, column) {
    const references = await queryInterface.getForeignKeyReferencesForTable(table);
    for (const reference of references.filter((ref) => ref.columnName === column)) {
        await queryInterface.removeConstraint(table, reference.constraintName);
    }
}

module.exports = {
    columnExists,
    addColumnIfMissing,
    removeColumnIfExists,
    addIndexIfMissing,
    removeIndexesOn,
    addForeignKeyIfMissing,
    removeForeignKeysOn
};
