'use strict';

/**
 * Booking requests now store the name of an admin-managed service (services.name, up to 100
 * characters) instead of one of the six fixed service types, so service_type grows from 50 to 100.
 * Existing values are unchanged. Re-running is harmless (changeColumn to the same definition).
 *
 * down shrinks the column back to 50 characters; it refuses to run while any stored value is longer,
 * rather than truncating patients' requests.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.changeColumn('appointment_requests', 'service_type', {
            type: Sequelize.STRING(100),
            allowNull: false,
            comment: 'Requested service: a services.name at booking time, or a legacy fixed type'
        });
    },

    async down(queryInterface, Sequelize) {
        const [rows] = await queryInterface.sequelize.query(
            'SELECT COUNT(*) AS n FROM appointment_requests WHERE CHAR_LENGTH(service_type) > 50'
        );
        if (Number(rows[0].n) > 0) {
            throw new Error('Cannot shrink appointment_requests.service_type: some requests use a service name longer than 50 characters');
        }
        await queryInterface.changeColumn('appointment_requests', 'service_type', {
            type: Sequelize.STRING(50),
            allowNull: false,
            comment: 'Type of dental service requested'
        });
    }
};
