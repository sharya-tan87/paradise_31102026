'use strict';

/**
 * sync() created a second dentist/service join table, `DentistServices`, from
 * a belongsToMany declared with a string `through` instead of the
 * DentistService model. The real join table is `dentist_services` (it carries
 * customPrice). Any links in the stray table are carried over, then it is
 * dropped.
 *
 * `down` does not recreate it: no migration ever defined that table.
 */
module.exports = {
    async up(queryInterface) {
        // Compared case-insensitively: servers with lower_case_table_names=1 report it as `dentistservices`.
        const tables = (await queryInterface.showAllTables()).map((table) => (typeof table === 'string' ? table : table.tableName));
        const strayTable = tables.find((table) => table.toLowerCase() === 'dentistservices');
        if (!strayTable) return;

        await queryInterface.sequelize.query(
            'INSERT INTO dentist_services (id, dentistProfileId, serviceId, customPrice, created_at, updated_at) ' +
            `SELECT UUID(), stray.dentistProfileId, stray.serviceId, NULL, stray.created_at, stray.updated_at FROM \`${strayTable}\` stray ` +
            'WHERE NOT EXISTS (SELECT 1 FROM dentist_services existing ' +
            'WHERE existing.dentistProfileId = stray.dentistProfileId AND existing.serviceId = stray.serviceId)'
        );
        await queryInterface.dropTable(strayTable);
    },

    async down() {}
};
