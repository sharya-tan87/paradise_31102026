const { Model, DataTypes } = require('sequelize');

const MONEY_FIELDS = ['subtotal', 'discount', 'taxAmount', 'totalAmount', 'amountPaid'];

const toCents = (value) => Math.round((Number(value) + Number.EPSILON) * 100);
const formatMoney = (cents) => (cents / 100).toFixed(2);

module.exports = (sequelize) => {
    class Invoice extends Model {
        static associate(models) {
            Invoice.belongsTo(models.Patient, { foreignKey: 'patientHN', targetKey: 'hn', as: 'patient' });
            Invoice.belongsTo(models.User, { foreignKey: 'createdBy', as: 'creator' });
            Invoice.hasMany(models.Treatment, { foreignKey: 'invoiceId', as: 'treatments' });
            Invoice.hasMany(models.Payment, { foreignKey: 'invoiceId', as: 'payments', onDelete: 'RESTRICT' });
        }

        /**
         * Allocates the next invoice number for the current (clinic) year:
         * INV-2026-00001, ... Safe under concurrency; call it inside the
         * transaction that creates the invoice so a rollback leaves no gap.
         * @param {{ transaction?: import('sequelize').Transaction }} [options]
         * @returns {Promise<string>}
         */
        static async generateInvoiceNumber(options = {}) {
            const { year, value } = await sequelize.models.SequenceCounter.nextForCurrentYear('invoice', options);
            return `INV-${year}-${String(value).padStart(5, '0')}`;
        }

        /**
         * paid once amountPaid reaches totalAmount (so a zero-total invoice,
         * e.g. fully discounted, is paid with nothing to collect), unpaid while
         * nothing has been paid, partially-paid in between.
         * @returns {'unpaid'|'partially-paid'|'paid'}
         */
        static derivePaymentStatus(amountPaid, totalAmount) {
            const paid = toCents(amountPaid);
            if (paid >= toCents(totalAmount)) return 'paid';
            return paid <= 0 ? 'unpaid' : 'partially-paid';
        }
    }

    const money = (extra = {}) => ({
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0.00,
        validate: { min: 0 },
        ...extra
    });

    Invoice.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        invoiceNumber: {
            type: DataTypes.STRING(50),
            allowNull: false,
            unique: true
        },
        patientHN: {
            type: DataTypes.STRING(50),
            allowNull: false,
            references: {
                model: 'patients',
                key: 'hn'
            }
        },
        invoiceDate: {
            type: DataTypes.DATEONLY,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        dueDate: {
            type: DataTypes.DATEONLY,
            allowNull: true
        },
        lineItems: {
            type: DataTypes.JSON, // [{ treatmentId, description, cost, date }]
            allowNull: false,
            defaultValue: []
        },
        subtotal: money(),
        discount: money(),
        vatIncluded: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        },
        taxAmount: money(),
        totalAmount: money(),
        // Cumulative amount received: always the sum of this invoice's payments rows (see Payment).
        // paymentStatus is derived from it on save.
        amountPaid: money(),
        balance: {
            type: DataTypes.VIRTUAL,
            get() {
                const total = this.getDataValue('totalAmount');
                const paid = this.getDataValue('amountPaid');
                if (total === undefined || paid === undefined) return undefined;
                return formatMoney(toCents(total) - toCents(paid));
            }
        },
        paymentStatus: {
            type: DataTypes.ENUM('unpaid', 'partially-paid', 'paid'),
            defaultValue: 'unpaid'
        },
        // Date and method of the latest payment (the last row of the payments ledger).
        paymentDate: {
            type: DataTypes.DATEONLY,
            allowNull: true
        },
        paymentMethod: {
            type: DataTypes.STRING(50),
            allowNull: true
        },
        createdBy: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'Users',
                key: 'id'
            }
        }
    }, {
        sequelize,
        modelName: 'Invoice',
        tableName: 'invoices',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        validate: {
            amountPaidWithinTotal() {
                if (toCents(this.amountPaid) > toCents(this.totalAmount)) {
                    throw new Error('amountPaid cannot exceed totalAmount');
                }
            }
        },
        // These run on create and instance save/update, not on bulk Invoice.update().
        hooks: {
            beforeValidate(invoice) {
                MONEY_FIELDS.forEach((field) => {
                    const value = invoice.getDataValue(field);
                    const touched = invoice.isNewRecord || invoice.changed(field);
                    if (touched && value !== null && value !== undefined && value !== '') {
                        invoice.setDataValue(field, formatMoney(toCents(value)));
                    }
                });
            },
            beforeSave(invoice, options) {
                const total = invoice.getDataValue('totalAmount');
                const paid = invoice.getDataValue('amountPaid');
                if (total === undefined || paid === undefined) return;

                invoice.paymentStatus = Invoice.derivePaymentStatus(paid, total);
                if (invoice.changed('paymentStatus') && options.fields && !options.fields.includes('paymentStatus')) {
                    options.fields.push('paymentStatus');
                }
            }
        }
    });

    return Invoice;
};
