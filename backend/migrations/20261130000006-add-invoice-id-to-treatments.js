'use strict';

const { addColumnIfMissing, addIndexIfMissing, addForeignKeyIfMissing, removeColumnIfExists } = require('./helpers/schema');

const FOREIGN_KEY = 'treatments_invoice_id_fk';

/**
 * Treatment IDs named in an invoice's lineItems JSON. Unreadable line items
 * are reported and skipped rather than failing the migration.
 */
function treatmentIdsOf(invoice) {
    let items = invoice.lineItems;
    if (typeof items === 'string') {
        try {
            items = JSON.parse(items);
        } catch (error) {
            console.warn(`Invoice ${invoice.id}: lineItems is not valid JSON, its treatments are not linked`);
            return [];
        }
    }
    if (!Array.isArray(items)) return [];
    return items.map((item) => item && item.treatmentId).filter((id) => typeof id === 'string' && id !== '');
}

/**
 * Links a treatment to the (single) invoice that bills it. Existing invoices
 * name their treatments in lineItems[].treatmentId; those links are
 * backfilled for treatments that exist and are not linked yet. A treatment
 * billed on several invoices gets the earliest one (invoice date, then
 * creation time). Re-running only fills links that are still missing.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await addColumnIfMissing(queryInterface, 'treatments', 'invoiceId', {
            type: Sequelize.UUID,
            allowNull: true
        });
        await addIndexIfMissing(queryInterface, 'treatments', ['invoiceId']);
        await addForeignKeyIfMissing(queryInterface, 'treatments', {
            name: FOREIGN_KEY,
            fields: ['invoiceId'],
            references: { table: 'invoices', field: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL'
        });

        await queryInterface.sequelize.transaction(async (transaction) => {
            const [invoices] = await queryInterface.sequelize.query(
                'SELECT id, lineItems FROM invoices ORDER BY invoiceDate ASC, created_at ASC, id ASC',
                { transaction }
            );
            for (const invoice of invoices) {
                const treatmentIds = treatmentIdsOf(invoice);
                if (treatmentIds.length === 0) continue;

                await queryInterface.sequelize.query(
                    'UPDATE treatments SET invoiceId = :invoiceId WHERE invoiceId IS NULL AND id IN (:treatmentIds)',
                    { replacements: { invoiceId: invoice.id, treatmentIds }, transaction }
                );
            }
        });
    },

    async down(queryInterface) {
        await removeColumnIfExists(queryInterface, 'treatments', 'invoiceId');
    }
};
