const { Model, DataTypes, Op, fn, col } = require('sequelize');
const { toSatang } = require('../utils/money');

/**
 * One payment received against an invoice. The ledger is append-only: a payment is never changed
 * or removed, and Invoice.amountPaid is kept equal to the sum of the invoice's payments by the code
 * that records them (inside the transaction that locks the invoice).
 */
const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'promptpay'];
const RECEIVER_ATTRIBUTES = ['id', 'username', 'firstName', 'lastName'];

const rejectChange = () => {
    throw new Error('Payments are append-only and cannot be changed or deleted');
};

module.exports = (sequelize) => {
    class Payment extends Model {
        static associate(models) {
            Payment.belongsTo(models.Invoice, { foreignKey: 'invoiceId', as: 'invoice', onDelete: 'RESTRICT' });
            Payment.belongsTo(models.User, { foreignKey: 'receivedBy', as: 'receiver', onDelete: 'SET NULL' });
        }

        /** Include options for an invoice's payments, oldest first, with who received each. */
        static ledgerInclude() {
            return {
                model: Payment,
                as: 'payments',
                include: [{ model: sequelize.models.User, as: 'receiver', attributes: RECEIVER_ATTRIBUTES }]
            };
        }

        /** `order` entries that sort an included ledger (see ledgerInclude) chronologically. */
        static ledgerOrder() {
            const ledger = { model: Payment, as: 'payments' };
            return [[ledger, 'paymentDate', 'ASC'], [ledger, 'created_at', 'ASC'], [ledger, 'id', 'ASC']];
        }

        /** Payments dated within [startDate, endDate] (inclusive, 'YYYY-MM-DD'). */
        static inPeriod(startDate, endDate) {
            return { paymentDate: { [Op.between]: [startDate, endDate] } };
        }

        /**
         * Money received in the period and the number of distinct invoices it was paid against.
         * @returns {Promise<{ total: number, invoiceCount: number }>} total in satang
         */
        static async summarise(startDate, endDate) {
            const row = await Payment.findOne({
                attributes: [
                    [fn('COALESCE', fn('SUM', col('amount')), 0), 'total'],
                    [fn('COUNT', fn('DISTINCT', col('invoiceId'))), 'invoiceCount']
                ],
                where: Payment.inPeriod(startDate, endDate),
                raw: true
            });
            return { total: toSatang(row.total), invoiceCount: Number(row.invoiceCount) };
        }

        /**
         * summarise() per calendar month of the payment date, in month order.
         * @returns {Promise<Array<{ month: string, total: number, invoiceCount: number }>>}
         *   month as 'YYYY-MM', total in satang
         */
        static async summariseByMonth(startDate, endDate) {
            const monthKey = fn('DATE_FORMAT', col('paymentDate'), '%Y-%m');
            const rows = await Payment.findAll({
                attributes: [
                    [monthKey, 'month'],
                    [fn('SUM', col('amount')), 'total'],
                    [fn('COUNT', fn('DISTINCT', col('invoiceId'))), 'invoiceCount']
                ],
                where: Payment.inPeriod(startDate, endDate),
                group: [monthKey],
                order: [[monthKey, 'ASC']],
                raw: true
            });
            return rows.map((row) => ({
                month: row.month,
                total: toSatang(row.total),
                invoiceCount: Number(row.invoiceCount)
            }));
        }
    }

    Payment.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        invoiceId: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'invoices',
                key: 'id'
            }
        },
        amount: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            validate: {
                isPositive(value) {
                    if (toSatang(value) <= 0) {
                        throw new Error('amount must be greater than 0');
                    }
                }
            }
        },
        paymentDate: {
            type: DataTypes.DATEONLY,
            allowNull: false
        },
        paymentMethod: {
            type: DataTypes.ENUM(...PAYMENT_METHODS),
            allowNull: false,
            validate: { isIn: [PAYMENT_METHODS] }
        },
        receivedBy: {
            type: DataTypes.UUID,
            allowNull: true,
            references: {
                model: 'Users',
                key: 'id'
            }
        },
        // Millisecond precision (DATETIME(3)) keeps payments recorded within one second in order.
        created_at: DataTypes.DATE(3),
        updated_at: DataTypes.DATE(3)
    }, {
        sequelize,
        modelName: 'Payment',
        tableName: 'payments',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        hooks: {
            beforeUpdate: rejectChange,
            beforeBulkUpdate: rejectChange,
            beforeDestroy: rejectChange,
            beforeBulkDestroy: rejectChange
        }
    });

    return Payment;
};
