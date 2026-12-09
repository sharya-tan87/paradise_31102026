const Joi = require('joi');
const { Patient, sequelize, Sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { parsePagination, sendValidationError } = require('../utils/validation');
const { validateInput, notFound, sendError } = require('../services/errors');
const {
    createPatientSchema,
    updatePatientSchema,
    blankToNull,
    isSearchablePhone,
    createPatient: createPatientRecord,
    countUpcomingAppointments,
    deactivatePatient
} = require('../services/patientService');
const { extractPortalUserId, assertLinkable, asLinkConflict } = require('../services/portalLinkService');

const { Op } = Sequelize;

const searchSchema = Joi.string().trim().max(100).allow('');

const escapeLike = (value) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

const buildSearchClause = (search) => {
    const pattern = `%${escapeLike(search)}%`;
    const conditions = [
        { hn: { [Op.like]: pattern } },
        { firstName: { [Op.like]: pattern } },
        { lastName: { [Op.like]: pattern } },
        { email: { [Op.like]: pattern } }
    ];
    // Phone is encrypted at rest, so it can only be matched exactly through its hash.
    if (isSearchablePhone(search)) {
        conditions.push({ phoneHash: Patient.hashPhone(search) });
    }
    return { [Op.or]: conditions };
};

const createPatient = async (req, res) => {
    try {
        const { force, ...data } = validateInput(createPatientSchema, req.body, { stripUnknown: true });
        const patient = await sequelize.transaction((transaction) =>
            createPatientRecord(data, { force, transaction })
        );

        logger.info('Patient created', { hn: patient.hn, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'patient', entityId: patient.hn, fields: Object.keys(data) });

        return res.status(201).json({ success: true, data: patient });
    } catch (error) {
        return sendError(res, error, 'Failed to create patient record');
    }
};

const listPatients = async (req, res) => {
    try {
        const pagination = parsePagination(req.query, { maxLimit: 100 });
        if (pagination.error) {
            return sendValidationError(res, pagination.error);
        }
        const { page, limit, offset } = pagination.value;
        const search = validateInput(searchSchema.label('search'), req.query.search ?? '');

        const where = { active: true, ...(search ? buildSearchClause(search) : {}) };

        const { count, rows } = await Patient.findAndCountAll({
            where,
            limit,
            offset,
            order: [['created_at', 'DESC']]
        });

        return res.status(200).json({
            success: true,
            data: rows,
            pagination: {
                total: count,
                page,
                limit,
                totalPages: Math.ceil(count / limit)
            }
        });
    } catch (error) {
        return sendError(res, error, 'Failed to fetch patients list');
    }
};

const getPatient = async (req, res) => {
    try {
        const patient = await Patient.findOne({ where: { hn: req.params.hn, active: true } });
        if (!patient) {
            throw notFound('Patient not found');
        }
        return res.status(200).json({ success: true, data: patient });
    } catch (error) {
        return sendError(res, error, 'Failed to fetch patient details', { hn: req.params.hn });
    }
};

const updatePatient = async (req, res) => {
    try {
        const { hn } = req.params;
        // Optional portal link (userId: uuid | null); a body may carry only that field.
        const { userId: portalUserId, rest } = extractPortalUserId(req.body);
        const linking = portalUserId !== undefined;
        const schema = linking ? updatePatientSchema.min(0) : updatePatientSchema;
        const changes = blankToNull(validateInput(schema, rest ?? {}, { stripUnknown: true }));

        let previousPortalUserId;
        const patient = await sequelize.transaction(async (transaction) => {
            const existing = await Patient.findOne({
                where: { hn, active: true },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!existing) {
                throw notFound('Patient not found');
            }
            if (linking) {
                await assertLinkable(hn, portalUserId, { transaction });
                previousPortalUserId = existing.userId ?? null;
                changes.userId = portalUserId;
            }
            return existing.update(changes, { transaction });
        }).catch((error) => { throw asLinkConflict(error); });

        logger.info('Patient updated', { hn, userId: req.user.userId, fields: Object.keys(changes) });
        recordAudit(req, {
            action: 'UPDATE',
            entityType: 'patient',
            entityId: hn,
            fields: Object.keys(changes),
            ...(linking && previousPortalUserId !== portalUserId
                ? { metadata: { portalLink: portalUserId ? 'linked' : 'unlinked', portalUserId, previousPortalUserId } }
                : {})
        });

        return res.status(200).json({
            success: true,
            data: patient,
            message: 'Patient record updated successfully'
        });
    } catch (error) {
        return sendError(res, error, 'Failed to update patient record', { hn: req.params.hn });
    }
};

/**
 * GET /api/patients/:hn/deactivation-impact
 * How many upcoming appointments deactivating this patient would cancel (for the confirmation).
 */
const getDeactivationImpact = async (req, res) => {
    try {
        const { hn } = req.params;
        const patient = await Patient.findOne({ where: { hn, active: true }, attributes: ['id'] });
        if (!patient) {
            throw notFound('Patient not found');
        }
        const upcomingAppointments = await countUpcomingAppointments(hn);
        return res.status(200).json({ success: true, data: { upcomingAppointments } });
    } catch (error) {
        return sendError(res, error, 'Failed to check the patient\'s upcoming appointments', { hn: req.params.hn });
    }
};

/**
 * DELETE /api/patients/:hn
 * Deactivates the patient and, in the same transaction, cancels their upcoming scheduled/confirmed
 * appointments and the open booking requests linked to them. data.cancelledAppointments is the count.
 */
const deletePatient = async (req, res) => {
    try {
        const { hn } = req.params;
        const result = await sequelize.transaction((transaction) =>
            deactivatePatient(hn, { userId: req.user.userId, transaction })
        );

        logger.info('Patient deactivated', { hn, userId: req.user.userId, ...result });
        recordAudit(req, { action: 'DEACTIVATE', entityType: 'patient', entityId: hn, before: { active: true }, after: { active: false } });

        return res.status(200).json({
            success: true,
            message: 'Patient record deactivated successfully',
            data: result
        });
    } catch (error) {
        return sendError(res, error, 'Failed to delete patient record', { hn: req.params.hn });
    }
};

module.exports = {
    createPatient,
    listPatients,
    getPatient,
    updatePatient,
    deletePatient,
    getDeactivationImpact
};
