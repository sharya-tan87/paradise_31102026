const Joi = require('joi');
const { Procedure, Treatment, Sequelize, sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { validateInput, conflict, notFound, sendError } = require('../services/errors');

const { Op, fn, col, where: sqlWhere } = Sequelize;

// Joi's .precision(2) silently rounds when values are converted; a price finer than one satang is
// rejected instead, so the stored price is always what was typed (same rule as services).
const price = Joi.number().min(0).max(99999999.99)
    .custom((value, helpers) => (Math.round(value * 100) / 100 === value ? value : helpers.error('number.precision', { limit: 2 })));

const fields = {
    // Normalised to upper case so "d1110" and "D1110" are one code.
    code: Joi.string().trim().uppercase().pattern(/^[A-Z0-9][A-Z0-9._-]{0,19}$/),
    label: Joi.string().trim().min(1).max(150),
    labelTh: Joi.string().trim().max(150).allow(null, ''),
    patientLabel: Joi.string().trim().max(150).allow(null, ''),
    patientLabelTh: Joi.string().trim().max(150).allow(null, ''),
    price: price,
    active: Joi.boolean(),
    sortOrder: Joi.number().integer().min(0).max(100000)
};

const createProcedureSchema = Joi.object({ ...fields, code: fields.code.required(), label: fields.label.required(), price: fields.price.required() });
const updateProcedureSchema = Joi.object(fields).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });
const reorderSchema = Joi.object({
    ids: Joi.array().items(Joi.string().guid()).min(1).max(1000).unique().required()
});
const listQuerySchema = Joi.object({
    active: Joi.boolean().truthy('true').falsy('false')
});

// Empty optional names are stored as NULL so the screens fall back to the English name.
const blankToNull = (value) => {
    const copy = { ...value };
    ['labelTh', 'patientLabel', 'patientLabelTh'].forEach((name) => {
        if (copy[name] === '') copy[name] = null;
    });
    return copy;
};

const ORDER = [['sortOrder', 'ASC'], ['code', 'ASC']];

const findProcedureOrThrow = async (id) => {
    const procedure = await Procedure.findByPk(id);
    if (!procedure) {
        throw notFound('Procedure not found');
    }
    return procedure;
};

const assertUniqueCode = async (code, excludeId) => {
    const where = { code };
    if (excludeId) {
        where.id = { [Op.ne]: excludeId };
    }
    if (await Procedure.findOne({ where, attributes: ['id'] })) {
        throw conflict('A procedure with this code already exists');
    }
};

/** Treatments store plain codes, so renaming a code that a treatment carries would orphan it. */
const countTreatmentsUsing = (code) => Treatment.count({
    where: sqlWhere(fn('JSON_CONTAINS', col('procedureCodes'), JSON.stringify(code)), 1)
});

// GET /api/procedures?active=  (clinical roles; includes inactive ones so old records resolve)
exports.getAllProcedures = async (req, res) => {
    try {
        const { active } = validateInput(listQuerySchema, req.query);
        const where = active === undefined ? {} : { active };
        res.json(await Procedure.findAll({ where, order: ORDER }));
    } catch (error) {
        sendError(res, error, 'Failed to fetch procedures');
    }
};

exports.createProcedure = async (req, res) => {
    try {
        const value = blankToNull(validateInput(createProcedureSchema, req.body));
        await assertUniqueCode(value.code);

        if (value.sortOrder === undefined) {
            // New procedures go to the end of the list.
            value.sortOrder = ((await Procedure.max('sortOrder')) || 0) + 10;
        }
        const procedure = await Procedure.create(value);

        logger.info('Procedure created', { id: procedure.id, code: procedure.code, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'procedure', entityId: procedure.id, after: procedure });
        res.status(201).json(procedure);
    } catch (error) {
        sendError(res, error, 'Failed to create procedure');
    }
};

exports.updateProcedure = async (req, res) => {
    try {
        const changes = blankToNull(validateInput(updateProcedureSchema, req.body));
        const procedure = await findProcedureOrThrow(req.params.id);

        if (changes.code && changes.code !== procedure.code) {
            await assertUniqueCode(changes.code, procedure.id);
            const used = await countTreatmentsUsing(procedure.code);
            if (used > 0) {
                throw conflict(`This procedure code is used by ${used} treatment record(s) and cannot be changed. Deactivate it and add a new procedure instead.`);
            }
        }

        const before = snapshot(procedure);
        await procedure.update(changes);

        logger.info('Procedure updated', { id: procedure.id, userId: req.user.userId, fields: Object.keys(changes) });
        recordAudit(req, { action: 'UPDATE', entityType: 'procedure', entityId: procedure.id, before, after: procedure });
        res.json(procedure);
    } catch (error) {
        sendError(res, error, 'Failed to update procedure', { id: req.params.id });
    }
};

// Procedures are never deleted (treatments reference them by code): deactivate instead.
exports.toggleProcedureStatus = async (req, res) => {
    try {
        const procedure = await findProcedureOrThrow(req.params.id);
        const wasActive = procedure.active;
        await procedure.update({ active: !wasActive });

        logger.info('Procedure status toggled', { id: procedure.id, active: procedure.active, userId: req.user.userId });
        recordAudit(req, {
            action: wasActive ? 'DEACTIVATE' : 'ACTIVATE',
            entityType: 'procedure',
            entityId: procedure.id,
            before: { active: wasActive },
            after: { active: procedure.active }
        });
        res.json(procedure);
    } catch (error) {
        sendError(res, error, 'Failed to toggle procedure status', { id: req.params.id });
    }
};

// PUT /api/procedures/order  { ids: [...] } — the listed procedures take that order; any not listed follow.
exports.reorderProcedures = async (req, res) => {
    try {
        const { ids } = validateInput(reorderSchema, req.body);

        const result = await sequelize.transaction(async (transaction) => {
            const all = await Procedure.findAll({ order: ORDER, transaction });
            const known = new Set(all.map((procedure) => procedure.id));
            const unknown = ids.filter((id) => !known.has(id));
            if (unknown.length > 0) {
                throw notFound('Procedure not found');
            }
            const listed = new Set(ids);
            const ordered = [...ids, ...all.filter((procedure) => !listed.has(procedure.id)).map((procedure) => procedure.id)];
            const byId = new Map(all.map((procedure) => [procedure.id, procedure]));

            for (const [index, id] of ordered.entries()) {
                const sortOrder = (index + 1) * 10;
                if (byId.get(id).sortOrder !== sortOrder) {
                    await byId.get(id).update({ sortOrder }, { transaction });
                }
            }
            return ordered.map((id) => byId.get(id));
        });

        logger.info('Procedures reordered', { count: ids.length, userId: req.user.userId });
        recordAudit(req, { action: 'UPDATE', entityType: 'procedure', entityId: null, fields: ['sortOrder'], metadata: { count: ids.length } });
        res.json(result);
    } catch (error) {
        sendError(res, error, 'Failed to reorder procedures');
    }
};
