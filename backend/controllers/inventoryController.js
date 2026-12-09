const Joi = require('joi');
const { Op } = require('sequelize');
const { InventoryItem, InventoryMovement, sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { toDetails, sendValidationError, parsePagination } = require('../utils/validation');
const { moneySchema, toSatang, toDecimalString } = require('../utils/money');
const { ServiceError, badRequest, notFound, validateInput, sendError } = require('../services/errors');

const MAX_INT = 2147483647;
// Largest single stock-in or stock-out; larger numbers are almost certainly typing mistakes.
const MAX_MOVEMENT_QUANTITY = 100000;
const NOTE_MAX_LENGTH = 255;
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

// The balance changes only through stock movements (POST /:id/movements), so every change is
// recorded with who made it and why; editing an item cannot set its quantity.
const updateSchema = itemSchema.keys({
    quantity: Joi.any().forbidden()
        .messages({ 'any.unknown': 'quantity cannot be edited; record a stock movement (in, out or adjust) instead' })
}).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const noteSchema = Joi.string().trim().max(NOTE_MAX_LENGTH).allow(null, '');

// in / out: how many units were received or issued. adjust: the balance actually counted, which
// becomes the new balance; a note explaining the difference is required.
const movementSchema = Joi.object({
    type: Joi.string().valid(...InventoryMovement.TYPES).required(),
    quantity: Joi.alternatives().conditional('type', {
        is: 'adjust',
        then: Joi.number().strict().integer().min(0).max(MAX_INT).required(),
        otherwise: Joi.number().strict().integer().min(1).max(MAX_MOVEMENT_QUANTITY).required()
    }),
    note: Joi.alternatives().conditional('type', {
        is: 'adjust',
        then: Joi.string().trim().min(1).max(NOTE_MAX_LENGTH).required()
            .messages({ 'any.required': 'note is required for an adjustment', 'string.empty': 'note is required for an adjustment' }),
        otherwise: noteSchema
    })
});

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
        // The starting quantity is recorded as the item's first stock-in, so its history adds up.
        const item = await sequelize.transaction(async (transaction) => {
            const created = await InventoryItem.create(toRecord(value), { transaction });
            if (created.quantity > 0) {
                await InventoryMovement.create({
                    itemId: created.id,
                    type: 'in',
                    quantity: created.quantity,
                    balanceAfter: created.quantity,
                    note: null,
                    performedBy: req.user.userId
                }, { transaction });
            }
            return created;
        });
        logger.info('Inventory item created', { itemId: item.id, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'inventory_item', entityId: item.id, after: item });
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

        const before = snapshot(item);
        await item.update(toRecord(value));
        logger.info('Inventory item updated', { itemId: item.id, userId: req.user.userId });
        recordAudit(req, { action: 'UPDATE', entityType: 'inventory_item', entityId: item.id, before, after: item });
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
        recordAudit(req, { action: 'DELETE', entityType: 'inventory_item', entityId: item.id, before: item, fields: ['itemName', 'quantity'] });
        return res.json({ message: 'Item deleted successfully' });
    } catch (err) {
        return sendError(res, err, 'Failed to delete inventory item');
    }
};

const toNote = (note) => (typeof note === 'string' && note.trim() ? note.trim() : null);

/**
 * Applies a movement to the current balance.
 * @returns {{ change: number, balanceAfter: number }}
 */
const applyMovement = (balance, { type, quantity }) => {
    if (type === 'in') {
        if (balance + quantity > MAX_INT) {
            throw badRequest('Validation failed', [{ field: 'quantity', message: 'The resulting balance would be too large' }]);
        }
        return { change: quantity, balanceAfter: balance + quantity };
    }
    if (type === 'out') {
        if (quantity > balance) {
            throw new ServiceError(409, `Not enough stock: only ${balance} in stock`, {
                code: 'INSUFFICIENT_STOCK',
                details: [{ field: 'quantity', message: `Cannot issue more than the ${balance} in stock` }]
            });
        }
        return { change: -quantity, balanceAfter: balance - quantity };
    }
    if (quantity === balance) {
        throw badRequest('Validation failed', [{ field: 'quantity', message: 'The counted quantity equals the current balance; nothing to adjust' }]);
    }
    return { change: quantity - balance, balanceAfter: quantity };
};

// POST /api/inventory/:id/movements  { type: 'in' | 'out' | 'adjust', quantity, note? }
// Responds 201 { item, movement } with the item's new balance.
exports.recordMovement = async (req, res) => {
    try {
        const input = validateInput(movementSchema, req.body ?? {});

        const result = await sequelize.transaction(async (transaction) => {
            // The row lock makes concurrent movements of the same item apply one after the other,
            // so a stock-out can never take the balance below zero.
            const item = await InventoryItem.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!item) {
                throw notFound('Item not found');
            }
            const { change, balanceAfter } = applyMovement(item.quantity, input);
            await item.update({ quantity: balanceAfter }, { transaction });
            const movement = await InventoryMovement.create({
                itemId: item.id,
                type: input.type,
                quantity: change,
                balanceAfter,
                note: toNote(input.note),
                performedBy: req.user.userId
            }, { transaction });
            return { item, movement };
        });

        logger.info('Inventory stock movement recorded', {
            itemId: result.item.id,
            movementId: result.movement.id,
            type: result.movement.type,
            change: result.movement.quantity,
            userId: req.user.userId
        });
        recordAudit(req, { action: 'UPDATE', entityType: 'inventory_item', entityId: result.item.id, before: { quantity: result.movement.balanceAfter - result.movement.quantity }, after: { quantity: result.movement.balanceAfter }, metadata: { movementType: result.movement.type } });
        return res.status(201).json(result);
    } catch (err) {
        return sendError(res, err, 'Failed to record stock movement');
    }
};

// GET /api/inventory/:id/movements?page=&limit=  newest first
exports.listMovements = async (req, res) => {
    const pagination = parsePagination(req.query, { maxLimit: 100, defaultLimit: 20 });
    if (pagination.error) {
        return sendValidationError(res, pagination.error);
    }
    const { page, limit, offset } = pagination.value;

    try {
        const item = await InventoryItem.findByPk(req.params.id, {
            attributes: ['id', 'itemName', 'quantity', 'reorderLevel']
        });
        if (!item) {
            return itemNotFound(res);
        }

        const { count, rows } = await InventoryMovement.findAndCountAll({
            where: { itemId: item.id },
            include: [InventoryMovement.performerInclude()],
            order: [['created_at', 'DESC'], ['id', 'DESC']],
            limit,
            offset
        });

        return res.json({
            success: true,
            item,
            data: rows,
            pagination: { total: count, page, limit, totalPages: Math.ceil(count / limit) }
        });
    } catch (err) {
        return sendError(res, err, 'Failed to list stock movements');
    }
};
