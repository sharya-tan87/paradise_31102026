'use strict';

const { randomUUID } = require('crypto');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        // Create services table
        await queryInterface.createTable('services', {
            id: {
                type: Sequelize.UUID,
                defaultValue: Sequelize.UUIDV4,
                primaryKey: true
            },
            name: {
                type: Sequelize.STRING(100),
                allowNull: false,
                unique: true
            },
            nameTh: {
                type: Sequelize.STRING(100),
                allowNull: true
            },
            description: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            descriptionTh: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            category: {
                type: Sequelize.ENUM('general', 'cosmetic', 'orthodontics', 'surgical', 'preventive', 'restorative', 'pediatric'),
                allowNull: false,
                defaultValue: 'general'
            },
            basePrice: {
                type: Sequelize.DECIMAL(10, 2),
                allowNull: true
            },
            duration: {
                type: Sequelize.INTEGER,
                allowNull: true,
                defaultValue: 30
            },
            active: {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: true
            },
            sortOrder: {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0
            },
            created_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updated_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP')
            }
        });

        // Seed initial services. INSERT IGNORE keeps this re-runnable on a
        // database whose services table was created and filled by sync().
        const now = new Date();
        const services = [
            { name: 'General Checkup', nameTh: 'ตรวจสุขภาพฟันทั่วไป', category: 'general', basePrice: 500, duration: 30, sortOrder: 1 },
            { name: 'Teeth Cleaning', nameTh: 'ขูดหินปูน', category: 'preventive', basePrice: 800, duration: 45, sortOrder: 2 },
            { name: 'Teeth Whitening', nameTh: 'ฟอกสีฟัน', category: 'cosmetic', basePrice: 3500, duration: 60, sortOrder: 3 },
            { name: 'Dental Filling', nameTh: 'อุดฟัน', category: 'restorative', basePrice: 1200, duration: 45, sortOrder: 4 },
            { name: 'Root Canal Treatment', nameTh: 'รักษารากฟัน', category: 'surgical', basePrice: 8000, duration: 90, sortOrder: 5 },
            { name: 'Tooth Extraction', nameTh: 'ถอนฟัน', category: 'surgical', basePrice: 1500, duration: 30, sortOrder: 6 },
            { name: 'Dental Implant', nameTh: 'รากฟันเทียม', category: 'surgical', basePrice: 45000, duration: 120, sortOrder: 7 },
            { name: 'Porcelain Veneer', nameTh: 'วีเนียร์เคลือบฟัน', category: 'cosmetic', basePrice: 15000, duration: 60, sortOrder: 8 },
            { name: 'Dental Crown', nameTh: 'ครอบฟัน', category: 'restorative', basePrice: 12000, duration: 60, sortOrder: 9 },
            { name: 'Dental Bridge', nameTh: 'สะพานฟัน', category: 'restorative', basePrice: 25000, duration: 90, sortOrder: 10 },
            { name: 'Braces (Metal)', nameTh: 'จัดฟันโลหะ', category: 'orthodontics', basePrice: 45000, duration: 60, sortOrder: 11 },
            { name: 'Clear Aligners', nameTh: 'จัดฟันใส', category: 'orthodontics', basePrice: 80000, duration: 60, sortOrder: 12 },
            { name: 'Pediatric Checkup', nameTh: 'ตรวจฟันเด็ก', category: 'pediatric', basePrice: 400, duration: 30, sortOrder: 13 },
            { name: 'Fluoride Treatment', nameTh: 'เคลือบฟลูออไรด์', category: 'preventive', basePrice: 600, duration: 20, sortOrder: 14 },
            { name: 'Dental Sealant', nameTh: 'เคลือบหลุมร่องฟัน', category: 'preventive', basePrice: 800, duration: 30, sortOrder: 15 },
            { name: 'Gum Treatment', nameTh: 'รักษาโรคเหงือก', category: 'surgical', basePrice: 3000, duration: 45, sortOrder: 16 },
            { name: 'Wisdom Tooth Removal', nameTh: 'ผ่าฟันคุด', category: 'surgical', basePrice: 5000, duration: 60, sortOrder: 17 },
            { name: 'Dentures', nameTh: 'ฟันปลอม', category: 'restorative', basePrice: 20000, duration: 60, sortOrder: 18 }
        ];

        await queryInterface.bulkInsert(
            'services',
            services.map((service) => ({ id: randomUUID(), ...service, active: true, created_at: now, updated_at: now })),
            { ignoreDuplicates: true }
        );
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.dropTable('services');
    }
};
