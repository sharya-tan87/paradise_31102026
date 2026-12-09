const Joi = require('joi');
const { Op } = require('sequelize');
const { AuditLog } = require('../models');
const { dateOnly, toDetails, sendValidationError, parsePagination } = require('../utils/validation');
const { startOfClinicDay } = require('../utils/clinicTime');
const { sendError } = require('../services/errors');

/**
 * GET /api/admin/audit-logs (admin only; read-only — there is no endpoint that
 * changes or deletes audit entries).
 *
 * Query: page, limit (max 100), from / to (inclusive clinic-local dates,
 * YYYY-MM-DD), actorId (uuid), actor (part of the username snapshot), action,
 * entityType, entityId. Newest first.
 */
const querySchema = Joi.object({
    page: Joi.any(),
    limit: Joi.any(),
    from: dateOnly,
    to: dateOnly,
    actorId: Joi.string().guid(),
    actor: Joi.string().trim().max(50).allow(''),
    action: Joi.string().valid(...AuditLog.ACTIONS),
    entityType: Joi.string().valid(...AuditLog.ENTITY_TYPES),
    entityId: Joi.string().trim().max(64)
});

const LIST_ATTRIBUTES = [
    'id', 'created_at', 'actorId', 'actorUsername', 'actorRole', 'action',
    'entityType', 'entityId', 'changes', 'ipAddress', 'userAgent'
];

const escapeLike = (value) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** The day after a 'YYYY-MM-DD' date. */
const nextDay = (date) => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

const buildWhere = (filters) => {
    const where = {};
    if (filters.from || filters.to) {
        where.created_at = {};
        if (filters.from) where.created_at[Op.gte] = startOfClinicDay(filters.from);
        if (filters.to) where.created_at[Op.lt] = startOfClinicDay(nextDay(filters.to));
    }
    if (filters.actorId) where.actorId = filters.actorId;
    if (filters.actor) where.actorUsername = { [Op.like]: `%${escapeLike(filters.actor)}%` };
    if (filters.action) where.action = filters.action;
    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.entityId) where.entityId = filters.entityId;
    return where;
};

const toEntry = (row) => ({
    id: row.id,
    createdAt: row.created_at,
    actor: { id: row.actorId, username: row.actorUsername, role: row.actorRole },
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    changes: row.changes,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent
});

exports.listAuditLogs = async (req, res) => {
    const { error, value } = querySchema.validate(req.query, { abortEarly: false });
    if (error) {
        return sendValidationError(res, toDetails(error));
    }
    if (value.from && value.to && value.from > value.to) {
        return sendValidationError(res, [{ field: 'to', message: 'endDate must not be before startDate', code: 'END_BEFORE_START' }]);
    }
    const pagination = parsePagination(req.query, { maxLimit: 100, defaultLimit: 25 });
    if (pagination.error) {
        return sendValidationError(res, pagination.error);
    }
    const { page, limit, offset } = pagination.value;

    try {
        const { count, rows } = await AuditLog.findAndCountAll({
            where: buildWhere(value),
            attributes: LIST_ATTRIBUTES,
            order: [['created_at', 'DESC'], ['id', 'DESC']],
            limit,
            offset
        });
        return res.json({
            success: true,
            data: rows.map(toEntry),
            pagination: {
                total: count,
                page,
                limit,
                totalPages: Math.ceil(count / limit)
            },
            filters: {
                actions: AuditLog.ACTIONS,
                entityTypes: AuditLog.ENTITY_TYPES
            }
        });
    } catch (err) {
        return sendError(res, err, 'Failed to fetch audit logs');
    }
};
