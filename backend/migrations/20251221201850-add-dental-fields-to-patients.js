'use strict';

const { addColumnIfMissing } = require('./helpers/schema');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await addColumnIfMissing(queryInterface, 'patients', 'dentalComplaint', {
      type: Sequelize.TEXT,
      allowNull: true
    });
    await addColumnIfMissing(queryInterface, 'patients', 'lastDentalVisit', {
      type: Sequelize.STRING(100),
      allowNull: true
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn('patients', 'lastDentalVisit');
    await queryInterface.removeColumn('patients', 'dentalComplaint');
  }
};
