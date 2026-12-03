'use strict';

const { addColumnIfMissing } = require('./helpers/schema');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await addColumnIfMissing(queryInterface, 'dentist_profiles', 'imagePath', {
            type: Sequelize.STRING,
            allowNull: true
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.removeColumn('dentist_profiles', 'imagePath');
    }
};
