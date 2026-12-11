const Joi = require('joi');
const { Op } = require('sequelize');
const { Invoice, Patient, Payment, Treatment, User, sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { tax } = require('../config/business');
const { dateOnly, toDetails, sendValidationError } = require('../utils/validation');
const { moneySchema, positiveMoneySchema, toSatang, toDecimalString, toBaht, applyRate } = require('../utils/money');
const { todayInClinic } = require('../utils/clinicTime');
const { badRequest, notFound, conflict, sendError } = require('../services/errors');
const { labelsForCodes } = require('../services/procedureService');

const PAYMENT_STATUSES = Invoice.rawAttributes.paymentStatus.values;
const PAYMENT_METHODS = Payment.rawAttributes.paymentMethod.values;
const MAX_TREATMENTS_PER_INVOICE = 100;

const listQuerySchema = Joi.object({
    status: Joi.string().valid('all', ...PAYMENT_STATUSES),
    patientHN: Joi.string().trim().max(50),
    startDate: dateOnly,
    endDate: dateOnly,
    search: Joi.string().trim().max(100).allow('')
});

const createInvoiceSchema = Joi.object({
    patientHN: Joi.string().trim().max(50).required(),
    treatmentIds: Joi.array()
        .items(Joi.string().guid())
        .min(1)
        .max(MAX_TREATMENTS_PER_INVOICE)
        .unique()
        .required(),
    dueDate: dateOnly.allow(null),
    discount: moneySchema.default(0),
    vatIncluded: Joi.boolean().strict()
});

const paymentSchema = Joi.object({
    amount: positiveMoneySchema.required(),
    paymentDate: dateOnly,
    paymentMethod: Joi.string().valid(...PAYMENT_METHODS).required()
});

const validate = (schema, data) => schema.validate(data, { abortEarly: false });

const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');

const invoiceDateFilter = (startDate, endDate) => {
    if (startDate && endDate) return { [Op.between]: [startDate, endDate] };
    if (startDate) return { [Op.gte]: startDate };
    if (endDate) return { [Op.lte]: endDate };
    return undefined;
};

exports.listInvoices = async (req, res) => {
    const { error, value } = validate(listQuerySchema, req.query);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }
    const { status, patientHN, startDate, endDate, search } = value;
    if (startDate && endDate && startDate > endDate) {
        return sendValidationError(res, [{ field: 'endDate', message: 'endDate must not be before startDate' }]);
    }

    try {
        const where = {};
        if (status && status !== 'all') where.paymentStatus = status;
        if (patientHN) where.patientHN = patientHN;
        const dateFilter = invoiceDateFilter(startDate, endDate);
        if (dateFilter) where.invoiceDate = dateFilter;

        const pattern = search ? `%${escapeLike(search)}%` : null;
        const invoices = await Invoice.findAll({
            where,
            include: [{
                model: Patient,
                as: 'patient',
                attributes: ['firstName', 'lastName', 'hn', 'phone'],
                where: pattern ? {
                    [Op.or]: [
                        { firstName: { [Op.like]: pattern } },
                        { lastName: { [Op.like]: pattern } },
                        { hn: { [Op.like]: pattern } }
                    ]
                } : undefined,
                required: Boolean(pattern)
            }],
            order: [['invoiceDate', 'DESC'], ['created_at', 'DESC']]
        });

        return res.json(invoices);
    } catch (err) {
        return sendError(res, err, 'Failed to fetch invoices');
    }
};

exports.getInvoice = async (req, res) => {
    try {
        const invoice = await Invoice.findOne({
            where: { invoiceNumber: req.params.invoiceNumber },
            include: [
                {
                    model: Patient,
                    as: 'patient',
                    attributes: ['firstName', 'lastName', 'hn', 'phone', 'email', 'address']
                },
                {
                    model: User,
                    as: 'creator',
                    attributes: ['firstName', 'lastName']
                },
                Payment.ledgerInclude()
            ],
            order: Payment.ledgerOrder()
        });

        if (!invoice) {
            return res.status(404).json({ success: false, message: 'Invoice not found' });
        }
        return res.json(invoice);
    } catch (err) {
        return sendError(res, err, 'Failed to fetch invoice');
    }
};

/**
 * Locks the selected treatments and checks that they all belong to the patient and are not on
 * another invoice yet. The row lock makes a concurrent request for the same treatments wait and
 * then see them as invoiced.
 */
const loadInvoiceableTreatments = async (patientHN, treatmentIds, transaction) => {
    const treatments = await Treatment.findAll({
        where: { id: { [Op.in]: treatmentIds }, patientHN },
        order: [['treatmentDate', 'ASC'], ['created_at', 'ASC']],
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (treatments.length !== treatmentIds.length) {
        throw badRequest('One or more treatments do not exist or belong to another patient', [
            { field: 'treatmentIds', message: 'Every treatment must exist and belong to the selected patient' }
        ]);
    }
    if (treatments.some((treatment) => treatment.invoiceId)) {
        throw conflict('One or more treatments have already been invoiced');
    }
    return treatments;
};

/**
 * Totals in satang. The `vatIncluded` flag means "add VAT": when true, VAT at tax.vatRate is
 * charged ON TOP of the discounted subtotal (prices are VAT-exclusive).
 */
const calculateTotals = (lineItemSatang, discountSatang, addVat) => {
    const subtotal = lineItemSatang.reduce((sum, cost) => sum + cost, 0);
    if (discountSatang > subtotal) {
        throw badRequest('Discount cannot exceed the subtotal', [
            { field: 'discount', message: `discount must be between 0 and ${toDecimalString(subtotal)}` }
        ]);
    }
    const taxable = subtotal - discountSatang;
    const taxAmount = addVat ? applyRate(taxable, tax.vatRate) : 0;
    return { subtotal, discount: discountSatang, taxAmount, totalAmount: taxable + taxAmount };
};

exports.createInvoice = async (req, res) => {
    const { error, value } = validate(createInvoiceSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }
    const { patientHN, treatmentIds, dueDate, discount } = value;
    const addVat = value.vatIncluded ?? tax.vatIncludedByDefault;
    const invoiceDate = todayInClinic();
    if (dueDate && dueDate < invoiceDate) {
        return sendValidationError(res, [{ field: 'dueDate', message: 'dueDate must not be before the invoice date' }]);
    }

    try {
        const invoice = await sequelize.transaction(async (transaction) => {
            const patient = await Patient.findOne({ where: { hn: patientHN }, attributes: ['hn'], transaction });
            if (!patient) {
                throw notFound('Patient not found');
            }

            const treatments = await loadInvoiceableTreatments(patientHN, treatmentIds, transaction);
            const costs = treatments.map((treatment) => toSatang(treatment.estimatedCost));
            const totals = calculateTotals(costs, toSatang(discount), addVat);
            // Without a description the line names its procedures (clinic-maintained names, not raw codes).
            const labelsOf = await labelsForCodes(treatments.flatMap((treatment) => treatment.procedureCodes || []), { transaction });
            const lineItems = treatments.map((treatment, index) => ({
                treatmentId: treatment.id,
                description: treatment.description || labelsOf(treatment.procedureCodes).join(', ') || 'Treatment',
                date: treatment.treatmentDate,
                cost: toBaht(costs[index])
            }));

            const created = await Invoice.create({
                invoiceNumber: await Invoice.generateInvoiceNumber({ transaction }),
                patientHN,
                invoiceDate,
                dueDate: dueDate || null,
                lineItems,
                subtotal: toDecimalString(totals.subtotal),
                discount: toDecimalString(totals.discount),
                vatIncluded: addVat,
                taxAmount: toDecimalString(totals.taxAmount),
                totalAmount: toDecimalString(totals.totalAmount),
                amountPaid: toDecimalString(0),
                createdBy: req.user.userId
            }, { transaction });

            await Treatment.update(
                { invoiceId: created.id },
                { where: { id: { [Op.in]: treatmentIds } }, transaction }
            );
            return created;
        });

        logger.info('Invoice created', {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            userId: req.user.userId
        });
        recordAudit(req, { action: 'CREATE', entityType: 'invoice', entityId: invoice.id, after: invoice, metadata: { invoiceNumber: invoice.invoiceNumber, treatmentCount: treatmentIds.length } });
        return res.status(201).json(invoice);
    } catch (err) {
        return sendError(res, err, 'Failed to create invoice', { userId: req.user.userId });
    }
};

/**
 * Appends a payment to the invoice's ledger and adds it to the cumulative amountPaid. The invoice
 * row is locked for the whole transaction so simultaneous payments are applied one after the other
 * against the real balance, and amountPaid always equals the sum of the ledger.
 */
exports.recordPayment = async (req, res) => {
    const { error, value } = validate(paymentSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }
    const today = todayInClinic();
    const paymentDate = value.paymentDate || today;
    if (paymentDate > today) {
        return sendValidationError(res, [{ field: 'paymentDate', message: 'paymentDate cannot be in the future' }]);
    }
    const amount = toSatang(value.amount);

    try {
        const result = await sequelize.transaction(async (transaction) => {
            const locked = await Invoice.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!locked) {
                throw notFound('Invoice not found');
            }
            if (locked.paymentStatus === 'paid') {
                throw conflict('Invoice is already fully paid');
            }
            if (paymentDate < locked.invoiceDate) {
                throw badRequest('Validation failed', [
                    { field: 'paymentDate', message: 'paymentDate cannot be before the invoice date' }
                ]);
            }

            const total = toSatang(locked.totalAmount);
            const paid = toSatang(locked.amountPaid);
            const balance = total - paid;
            if (amount > balance) {
                throw badRequest('Payment exceeds the outstanding balance', [
                    { field: 'amount', message: `amount must not exceed the balance of ${toDecimalString(balance)}` }
                ]);
            }

            // paymentDate/paymentMethod describe the latest payment by date; a back-dated payment
            // leaves them alone. The model derives paymentStatus from amountPaid on save.
            const isLatest = !locked.paymentDate || paymentDate >= locked.paymentDate;
            await locked.update({
                amountPaid: toDecimalString(paid + amount),
                ...(isLatest && { paymentDate, paymentMethod: value.paymentMethod })
            }, { transaction });
            const payment = await Payment.create({
                invoiceId: locked.id,
                amount: toDecimalString(amount),
                paymentDate,
                paymentMethod: value.paymentMethod,
                receivedBy: req.user.userId
            }, { transaction });

            const updated = await Invoice.findByPk(locked.id, {
                include: [Payment.ledgerInclude()],
                order: Payment.ledgerOrder(),
                transaction
            });
            return { invoice: updated, paymentId: payment.id };
        });

        const body = result.invoice.toJSON();
        logger.info('Payment recorded', {
            invoiceId: body.id,
            paymentId: result.paymentId,
            amount: toDecimalString(amount),
            paymentMethod: value.paymentMethod,
            userId: req.user.userId
        });
        recordAudit(req, { action: 'PAYMENT_RECORDED', entityType: 'invoice', entityId: body.id, after: { amountPaid: body.amountPaid, paymentStatus: body.paymentStatus }, fields: ['amountPaid', 'paymentStatus'], metadata: { invoiceNumber: body.invoiceNumber, paymentId: result.paymentId, amount: toDecimalString(amount), paymentMethod: value.paymentMethod } });
        return res.json({ ...body, payment: body.payments.find((row) => row.id === result.paymentId) });
    } catch (err) {
        return sendError(res, err, 'Failed to record payment', { invoiceId: req.params.id });
    }
};
