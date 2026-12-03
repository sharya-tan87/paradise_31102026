'use strict';

/** Requests entered by staff (walk-in / phone) may have no email address. */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.changeColumn('appointment_requests', 'email', {
            type: Sequelize.STRING(255),
            allowNull: true,
            comment: 'Patient email address (optional for requests entered by staff)'
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize.query("UPDATE appointment_requests SET email = '' WHERE email IS NULL");
        await queryInterface.changeColumn('appointment_requests', 'email', {
            type: Sequelize.STRING(255),
            allowNull: false,
            comment: 'Patient email address'
        });
    }
};
