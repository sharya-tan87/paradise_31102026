const Joi = require('joi');
const { Op } = require('sequelize');
const { Expense } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { dateOnly, toDetails, sendValidationError } = require('../utils/validation');
const { positiveMoneySchema, toSatang, toDecimalString } = require('../utils/money');
const { sendError } = require('../services/errors');

const CATEGORIES = Expense.rawAttributes.category.values;
const REQUIRED_ON_CREATE = ['expenseDate', 'category', 'description', 'amount'];

// Optional text fields accept null or '' to mean "none"; both are stored as NULL.
const expenseSchema = Joi.object({
    expenseDate: dateOnly,
    category: Joi.string().valid(...CATEGORIES),
    description: Joi.string().trim().min(1).max(2000),
    amount: positiveMoneySchema,
    vendor: Joi.string().trim().max(255).allow(null, ''),
    receiptUrl: Joi.string().trim().max(255).uri({ scheme: ['http', 'https'] }).allow(null, '')
        .messages({ 'string.uriCustomScheme': 'receiptUrl must be an http or https URL' })
});

const createSchema = expenseSchema.fork(REQUIRED_ON_CREATE, (field) => field.required());
const updateSchema = expenseSchema.min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const listQuerySchema = Joi.object({
    category: Joi.string().valid(...CATEGORIES),
    startDate: dateOnly,
    endDate: dateOnly
});

const validate = (schema, data) => schema.validate(data, { abortEarly: false });

const toRecord = (value) => {
    const record = { ...value };
    if (record.amount !== undefined) record.amount = toDecimalString(toSatang(record.amount));
    ['vendor', 'receiptUrl'].forEach((field) => {
        if (record[field] === '') record[field] = null;
    });
    return record;
};

const expenseNotFound = (res) => res.status(404).json({ success: false, message: 'Expense not found' });

exports.listExpenses = async (req, res) => {
    const { error, value } = validate(listQuerySchema, req.query);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }
    const { category, startDate, endDate } = value;
    if (startDate && endDate && startDate > endDate) {
        return sendValidationError(res, [{ field: 'endDate', message: 'endDate must not be before startDate' }]);
    }

    try {
        const where = {};
        if (category) where.category = category;
        if (startDate || endDate) {
            where.expenseDate = {};
            if (startDate) where.expenseDate[Op.gte] = startDate;
            if (endDate) where.expenseDate[Op.lte] = endDate;
        }

        const expenses = await Expense.findAll({
            where,
            order: [['expenseDate', 'DESC'], ['created_at', 'DESC']]
        });
        return res.json(expenses);
    } catch (err) {
        return sendError(res, err, 'Failed to list expenses');
    }
};

exports.createExpense = async (req, res) => {
    const { error, value } = validate(createSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const expense = await Expense.create(toRecord(value));
        logger.info('Expense created', { expenseId: expense.id, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'expense', entityId: expense.id, after: expense });
        return res.status(201).json(expense);
    } catch (err) {
        return sendError(res, err, 'Failed to create expense');
    }
};

exports.updateExpense = async (req, res) => {
    const { error, value } = validate(updateSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const expense = await Expense.findByPk(req.params.id);
        if (!expense) {
            return expenseNotFound(res);
        }

        const before = snapshot(expense);
        await expense.update(toRecord(value));
        logger.info('Expense updated', { expenseId: expense.id, userId: req.user.userId });
        recordAudit(req, { action: 'UPDATE', entityType: 'expense', entityId: expense.id, before, after: expense });
        return res.json(expense);
    } catch (err) {
        return sendError(res, err, 'Failed to update expense');
    }
};

exports.deleteExpense = async (req, res) => {
    try {
        const expense = await Expense.findByPk(req.params.id);
        if (!expense) {
            return expenseNotFound(res);
        }

        await expense.destroy();
        logger.info('Expense deleted', { expenseId: expense.id, userId: req.user.userId });
        recordAudit(req, { action: 'DELETE', entityType: 'expense', entityId: expense.id, before: expense, fields: ['expenseDate', 'category', 'amount'] });
        return res.json({ message: 'Expense deleted successfully' });
    } catch (err) {
        return sendError(res, err, 'Failed to delete expense');
    }
};
