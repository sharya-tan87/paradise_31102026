'use strict';

const { randomUUID } = require('crypto');

/**
 * Home-page promotions (the "packages" cards) and testimonials become data the clinic maintains in
 * the app (Dashboard > Website content) instead of strings in the frontend locale files.
 *
 * Each table is seeded, ONLY when this migration creates it, with exactly the content the website
 * showed until now (both languages, published), so the site looks the same after deploy. The clinic
 * then corrects, unpublishes or deletes entries itself. Because the seed runs only on creation, a
 * re-run never brings back an entry the clinic has removed.
 *
 * Every text column is plain text; the website renders it as text, never as HTML.
 */
const PROMOTIONS = [
    {
        icon: 'shield',
        featured: false,
        badgeTh: 'Health Package',
        badgeEn: 'Health Package',
        titleTh: 'สายเคลียร์ช่องปาก (General)',
        titleEn: 'General Oral Health Care',
        itemsTh: 'ขูดหินปูน + ขัดฟัน + ตรวจสุขภาพ',
        itemsEn: 'Scaling + Polishing + Check-up',
        priceLabelTh: 'ราคาพิเศษ',
        priceLabelEn: 'Special Price',
        priceAmount: 2990,
        highlightTh: null,
        highlightEn: null,
        finePrintTh: null,
        finePrintEn: null
    },
    {
        icon: 'star',
        featured: true,
        badgeTh: 'New Smile Package',
        badgeEn: 'New Smile Package',
        titleTh: 'สายจัดฟัน (Orthodontics)',
        titleEn: 'Orthodontics (Braces)',
        // One included item per line.
        itemsTh: 'ติดเครื่องมือครั้งแรก\nแถมฟรี! X-Ray + พิมพ์ปาก + ถ่ายรูป',
        itemsEn: 'Initial Braces Installation\nFree! X-Ray + Impression + Photos',
        priceLabelTh: 'เริ่มต้น',
        priceLabelEn: 'Starting from',
        priceAmount: 15990,
        highlightTh: null,
        highlightEn: null,
        finePrintTh: 'รับ 10 เคส/เดือน เท่านั้น',
        finePrintEn: 'Only 10 cases per month'
    },
    {
        icon: 'sparkles',
        featured: false,
        badgeTh: 'Bright Package',
        badgeEn: 'Bright Package',
        titleTh: 'สายขาวใส (Whitening)',
        titleEn: 'Teeth Whitening',
        itemsTh: 'ฟอกสีฟัน (Cool Light/Zoom)',
        itemsEn: 'Teeth Whitening (Cool Light/Zoom)',
        priceLabelTh: 'พิเศษ',
        priceLabelEn: 'Special',
        priceAmount: null,
        highlightTh: 'ส่วนลดพิเศษ 20%',
        highlightEn: 'Special Discount 20%',
        finePrintTh: 'ฟันขาวขึ้นทันทีหลังทำ',
        finePrintEn: 'Whiter teeth after treatment'
    }
];

const TESTIMONIALS = [
    {
        authorNameTh: 'คุณสมหญิง',
        authorNameEn: 'Somying K.',
        serviceTh: 'จัดฟันแบบใส',
        serviceEn: 'Clear Aligners',
        quoteTh: 'หมอมือเบามาก ไม่เจ็บเลย คลินิกสะอาด บรรยากาศดี พนักงานน่ารัก แนะนำเลยค่ะ',
        quoteEn: 'Very gentle dentist, no pain at all. Clean clinic, great atmosphere, lovely staff. Highly recommend!',
        rating: 5
    },
    {
        authorNameTh: 'คุณวิทยา',
        authorNameEn: 'Wittaya S.',
        serviceTh: 'รากฟันเทียม',
        serviceEn: 'Dental Implants',
        quoteTh: 'คลินิกสวยมาก ทันสมัย อุปกรณ์ครบครัน หมอให้คำปรึกษาดีมาก อธิบายชัดเจน',
        quoteEn: 'Beautiful modern clinic with complete equipment. Doctor gave excellent consultation and clear explanations.',
        rating: 5
    },
    {
        authorNameTh: 'คุณนภัสสร',
        authorNameEn: 'Napassorn P.',
        serviceTh: 'ฟอกสีฟัน',
        serviceEn: 'Teeth Whitening',
        quoteTh: 'ฟันขาวขึ้นจริงๆ เห็นผลชัดเจน ราคาไม่แพง คุ้มค่ามาก บริการดีเยี่ยม',
        quoteEn: 'Teeth really got whiter, clear results. Affordable price, great value. Excellent service.',
        rating: 5
    }
];

const withBookkeeping = (rows) => {
    const now = new Date();
    return rows.map((row, index) => ({
        id: randomUUID(),
        ...row,
        published: true,
        // Same order as the old page, spaced by 10 so an entry can be slotted in between.
        sortOrder: (index + 1) * 10,
        created_at: now,
        updated_at: now
    }));
};

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const tables = (await queryInterface.showAllTables()).map((table) => (typeof table === 'string' ? table : table.tableName));

        const common = {
            published: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
            sortOrder: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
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
        };
        const id = { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false };

        if (!tables.includes('promotions')) {
            await queryInterface.createTable('promotions', {
                id,
                icon: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'sparkles' },
                featured: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
                badgeTh: { type: Sequelize.STRING(60), allowNull: true },
                badgeEn: { type: Sequelize.STRING(60), allowNull: true },
                titleTh: { type: Sequelize.STRING(120), allowNull: false },
                titleEn: { type: Sequelize.STRING(120), allowNull: true },
                itemsTh: { type: Sequelize.STRING(600), allowNull: true },
                itemsEn: { type: Sequelize.STRING(600), allowNull: true },
                priceLabelTh: { type: Sequelize.STRING(60), allowNull: true },
                priceLabelEn: { type: Sequelize.STRING(60), allowNull: true },
                priceAmount: { type: Sequelize.DECIMAL(10, 2), allowNull: true },
                highlightTh: { type: Sequelize.STRING(80), allowNull: true },
                highlightEn: { type: Sequelize.STRING(80), allowNull: true },
                finePrintTh: { type: Sequelize.STRING(200), allowNull: true },
                finePrintEn: { type: Sequelize.STRING(200), allowNull: true },
                ...common
            });
            await queryInterface.addIndex('promotions', ['published', 'sortOrder'], { name: 'promotions_published_order' });
            await queryInterface.bulkInsert('promotions', withBookkeeping(PROMOTIONS));
        }

        if (!tables.includes('testimonials')) {
            await queryInterface.createTable('testimonials', {
                id,
                authorNameTh: { type: Sequelize.STRING(80), allowNull: false },
                authorNameEn: { type: Sequelize.STRING(80), allowNull: true },
                serviceTh: { type: Sequelize.STRING(100), allowNull: true },
                serviceEn: { type: Sequelize.STRING(100), allowNull: true },
                quoteTh: { type: Sequelize.STRING(600), allowNull: false },
                quoteEn: { type: Sequelize.STRING(600), allowNull: true },
                // 1-5 stars; NULL when the patient gave no star rating (no stars are shown).
                rating: { type: Sequelize.TINYINT, allowNull: true },
                ...common
            });
            await queryInterface.addIndex('testimonials', ['published', 'sortOrder'], { name: 'testimonials_published_order' });
            await queryInterface.bulkInsert('testimonials', withBookkeeping(TESTIMONIALS));
        }
    },

    async down(queryInterface) {
        await queryInterface.dropTable('testimonials');
        await queryInterface.dropTable('promotions');
    }
};
