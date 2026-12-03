'use strict';

/**
 * Counters behind Patient.generateHN, Invoice.generateInvoiceNumber and
 * AppointmentRequest.generateRequestId. Each counter starts at the highest
 * number already issued, so numbering continues where it left off. Existing
 * HNs come in two formats (HN-00042 and the older HN-2025-00042); both
 * continue from their last numeric part, as the old generator did.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('sequence_counters', {
            name: {
                type: Sequelize.STRING(64),
                primaryKey: true,
                allowNull: false
            },
            value: {
                type: Sequelize.INTEGER.UNSIGNED,
                allowNull: false
            }
        });

        const seedYearly = (prefix, table, column, pattern) => queryInterface.sequelize.query(
            `INSERT INTO sequence_counters (name, value) ` +
            `SELECT CONCAT('${prefix}:', year), MAX(number) FROM (` +
            `SELECT SUBSTRING(${column}, 5, 4) AS year, CAST(SUBSTRING_INDEX(${column}, '-', -1) AS UNSIGNED) AS number ` +
            `FROM ${table} WHERE ${column} REGEXP '${pattern}') numbered GROUP BY year`
        );

        await queryInterface.sequelize.query(
            "INSERT INTO sequence_counters (name, value) " +
            "SELECT 'patient_hn', MAX(CAST(SUBSTRING_INDEX(hn, '-', -1) AS UNSIGNED)) FROM patients " +
            "WHERE hn REGEXP '^HN-([0-9]{4}-)?[0-9]+$' HAVING MAX(CAST(SUBSTRING_INDEX(hn, '-', -1) AS UNSIGNED)) IS NOT NULL"
        );
        await seedYearly('invoice', 'invoices', 'invoiceNumber', '^INV-[0-9]{4}-[0-9]+$');
        await seedYearly('appointment_request', 'appointment_requests', 'request_id', '^REQ-[0-9]{4}-[0-9]+$');
    },

    async down(queryInterface) {
        await queryInterface.dropTable('sequence_counters');
    }
};
