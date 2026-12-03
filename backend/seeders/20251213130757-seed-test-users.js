'use strict';

const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');

/**
 * Development/test accounts, one per role, all with the password
 * `password123`. Refuses to run with NODE_ENV=production.
 */
const DEMO_USERS = [
    { username: 'admin', role: 'admin', firstName: 'Demo', lastName: 'Admin' },
    { username: 'manager', role: 'manager', firstName: 'Demo', lastName: 'Manager' },
    { username: 'dentist', role: 'dentist', firstName: 'Demo', lastName: 'Dentist' },
    { username: 'staff', role: 'staff', firstName: 'Demo', lastName: 'Staff' },
    { username: 'patient', role: 'patient', firstName: 'Demo', lastName: 'Patient' }
];

function assertNotProduction() {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('The demo user seeder must not run in production');
    }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        assertNotProduction();
        const passwordHash = await bcrypt.hash('password123', 10);
        const now = new Date();

        await queryInterface.bulkInsert(
            'Users',
            DEMO_USERS.map((user) => ({
                id: randomUUID(),
                ...user,
                email: `${user.username}@paradisedental.com`,
                password_hash: passwordHash,
                active: true,
                created_at: now,
                updated_at: now
            })),
            { ignoreDuplicates: true }
        );
    },

    async down(queryInterface, Sequelize) {
        assertNotProduction();
        await queryInterface.bulkDelete('Users', {
            username: { [Sequelize.Op.in]: DEMO_USERS.map((user) => user.username) }
        });
    }
};
