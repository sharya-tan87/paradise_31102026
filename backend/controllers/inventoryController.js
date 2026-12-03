const Joi = require('joi');
const { Op } = require('sequelize');
const { InventoryItem, sequelize } = require('../models');
const logger = require('../utils/logger');
const { toDetails, sendValidationError } = require('../utils/validation');
const { moneySchema, toSatang, toDecimalString } = require('../utils/money');
const { sendError } = require('../services/errors');

const MAX_INT = 2147483647;
const REQUIRED_ON_CREATE = ['itemName', 'quantity', 'reorderLevel', 'unitCost'];

const countSchema = Joi.number().strict().integer().min(0).max(MAX_INT);

// supplier accepts null or '' to mean "none"; both are stored as NULL.
const itemSchema = Joi.object({
    itemName: Joi.string().trim().min(1).max(255),
    quantity: countSchema,
    reorderLevel: countSchema,
    unitCost: moneySchema,
    supplier: Joi.string().trim().max(255).allow(null, '')
});

const createSchema = itemSchema.fork(REQUIRED_ON_CREATE, (field) => field.required());
const updateSchema = itemSchema.min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const listQuerySchema = Joi.object({
    lowStock: Joi.boolean()
});

const validate = (schema, data) => schema.validate(data, { abortEarly: false });

const toRecord = (value) => {
    const record = { ...value };
    if (record.unitCost !== undefined) record.unitCost = toDecimalString(toSatang(record.unitCost));
    if (record.supplier === '') record.supplier = null;
    return record;
};

const itemNotFound = (res) => res.status(404).json({ success: false, message: 'Item not found' });

exports.listInventory = async (req, res) => {
    const { error, value } = validate(listQuerySchema, req.query);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const where = value.lowStock
            ? { quantity: { [Op.lte]: sequelize.col('reorderLevel') } }
            : {};
        const items = await InventoryItem.findAll({
            where,
            order: [['itemName', 'ASC']]
        });
        return res.json(items);
    } catch (err) {
        return sendError(res, err, 'Failed to list inventory');
    }
};

exports.createItem = async (req, res) => {
    const { error, value } = validate(createSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const item = await InventoryItem.create(toRecord(value));
        logger.info('Inventory item created', { itemId: item.id, userId: req.user.userId });
        return res.status(201).json(item);
    } catch (err) {
        return sendError(res, err, 'Failed to create inventory item');
    }
};

exports.updateItem = async (req, res) => {
    const { error, value } = validate(updateSchema, req.body);
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const item = await InventoryItem.findByPk(req.params.id);
        if (!item) {
            return itemNotFound(res);
        }

        await item.update(toRecord(value));
        logger.info('Inventory item updated', { itemId: item.id, userId: req.user.userId });
        return res.json(item);
    } catch (err) {
        return sendError(res, err, 'Failed to update inventory item');
    }
};

exports.deleteItem = async (req, res) => {
    try {
        const item = await InventoryItem.findByPk(req.params.id);
        if (!item) {
            return itemNotFound(res);
        }

        await item.destroy();
        logger.info('Inventory item deleted', { itemId: item.id, userId: req.user.userId });
        return res.json({ message: 'Item deleted successfully' });
    } catch (err) {
        return sendError(res, err, 'Failed to delete inventory item');
    }
};
