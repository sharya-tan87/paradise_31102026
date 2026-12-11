'use strict';

const { randomUUID } = require('crypto');

/**
 * Procedures (code, names, price) become data the clinic maintains in the app instead of two
 * hard-coded lists (frontend/src/config/procedureCodes.js and backend/config/procedureCodes.js).
 *
 * The table is seeded with the 15 procedures that were hard-coded, with exactly their current
 * names and prices, so nothing changes on day one. The clinic corrects names and prices itself on
 * Service Management > Procedures. Re-running only inserts codes that are missing (INSERT IGNORE
 * semantics through the unique index), so it never overwrites a price the clinic has since edited.
 *
 * Treatments keep storing plain codes (Treatment.procedureCodes, JSON), so there is no foreign key
 * and no existing row is touched.
 */
const SEED = [
    ['D0120', 'Periodic Oral Evaluation', 'ตรวจสุขภาพช่องปากตามระยะ', 'Routine check-up', 'ตรวจสุขภาพช่องปาก', 500],
    ['D1110', 'Prophylaxis (Adult)', 'ขูดหินปูนและขัดฟัน (ผู้ใหญ่)', 'Scale and clean', 'ขูดหินปูน', 800],
    ['D2140', 'Amalgam Filling - 1 Surface', 'อุดฟันด้วยอะมัลกัม 1 ด้าน', 'Silver filling (1 surface)', 'อุดฟันสีเงิน (1 ด้าน)', 1200],
    ['D2150', 'Composite Filling - 1 Surface', 'อุดฟันด้วยคอมโพสิตเรซิน 1 ด้าน', 'Tooth-coloured filling (1 surface)', 'อุดฟันสีเหมือนฟัน (1 ด้าน)', 1500],
    ['D2750', 'Crown - Porcelain', 'ครอบฟันพอร์ซเลน', 'Porcelain crown', 'ครอบฟันพอร์ซเลน', 8000],
    ['D7140', 'Extraction, Erupted Tooth', 'ถอนฟันที่ขึ้นพ้นเหงือกแล้ว', 'Tooth extraction', 'ถอนฟัน', 1500],
    ['D0140', 'Limited Oral Evaluation', 'ตรวจช่องปากเฉพาะจุด', 'Check-up for a specific problem', 'ตรวจเฉพาะจุดที่มีอาการ', 400],
    ['D0220', 'Intraoral - Periapical First Image', 'ภาพรังสีรอบปลายรากฟัน (ภาพแรก)', 'Single-tooth X-ray', 'เอกซเรย์ฟันเฉพาะซี่', 200],
    ['D0272', 'Bitewings - Two Images', 'ภาพรังสีไบท์วิง 2 ภาพ', 'Cavity-check X-rays (2 images)', 'เอกซเรย์ตรวจฟันผุ (2 ภาพ)', 400],
    ['D1206', 'Topical Application of Fluoride Varnish', 'เคลือบฟลูออไรด์วาร์นิช', 'Fluoride treatment', 'เคลือบฟลูออไรด์', 300],
    ['D1351', 'Sealant - Per Tooth', 'เคลือบหลุมร่องฟัน (ต่อซี่)', 'Fissure sealant (per tooth)', 'เคลือบหลุมร่องฟัน (ต่อซี่)', 500],
    ['D3310', 'Endodontic Therapy, Anterior Tooth', 'รักษาคลองรากฟันหน้า', 'Root canal (front tooth)', 'รักษารากฟันหน้า', 5000],
    ['D3320', 'Endodontic Therapy, Bicuspid Tooth', 'รักษาคลองรากฟันกรามน้อย', 'Root canal (premolar)', 'รักษารากฟันกรามน้อย', 7000],
    ['D3330', 'Endodontic Therapy, Molar', 'รักษาคลองรากฟันกราม', 'Root canal (molar)', 'รักษารากฟันกราม', 9000],
    ['D4341', 'Periodontal Scaling and Root Planing', 'ขูดหินปูนและเกลารากฟัน', 'Deep cleaning below the gums', 'ขูดหินปูนใต้เหงือกและเกลารากฟัน', 2000]
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const tables = await queryInterface.showAllTables();
        const exists = tables.map((table) => (typeof table === 'string' ? table : table.tableName)).includes('procedures');

        if (!exists) {
            await queryInterface.createTable('procedures', {
                id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false },
                code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
                label: { type: Sequelize.STRING(150), allowNull: false },
                labelTh: { type: Sequelize.STRING(150), allowNull: true },
                patientLabel: { type: Sequelize.STRING(150), allowNull: true },
                patientLabelTh: { type: Sequelize.STRING(150), allowNull: true },
                price: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
                active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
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
            });
        }

        const now = new Date();
        await queryInterface.bulkInsert(
            'procedures',
            SEED.map(([code, label, labelTh, patientLabel, patientLabelTh, price], index) => ({
                id: randomUUID(),
                code,
                label,
                labelTh,
                patientLabel,
                patientLabelTh,
                price,
                active: true,
                // Same order as the old lists, spaced by 10 so a row can be slotted in between.
                sortOrder: (index + 1) * 10,
                created_at: now,
                updated_at: now
            })),
            { ignoreDuplicates: true }
        );
    },

    async down(queryInterface) {
        await queryInterface.dropTable('procedures');
    }
};
