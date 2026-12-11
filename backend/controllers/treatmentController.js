const Joi = require('joi');
const { Treatment, User, Patient, Appointment } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { dateOnly } = require('../utils/validation');
const { validateInput, badRequest, conflict, forbidden, notFound, sendError } = require('../services/errors');
const { assertActiveDentist, USER_PUBLIC_ATTRIBUTES } = require('../services/appointmentService');
const { todayInClinic } = require('../services/clinicCalendar');
const { resolveOfferedProcedures } = require('../services/procedureService');
const { toSatang, toBaht } = require('../utils/money');

const STATUSES = ['planned', 'in-progress', 'completed'];
const MANAGING_ROLES = ['admin', 'manager'];

const fields = {
    appointmentId: Joi.string().guid().allow(null),
    treatmentDate: dateOnly,
    // Whether a code exists and is offered is checked against the procedures table (the clinic
    // maintains it), not here; this only normalises the shape.
    procedureCodes: Joi.array().items(Joi.string().trim().uppercase().max(20)).min(1).max(30).unique(),
    description: Joi.string().trim().max(2000).allow(null, ''),
    // Always Universal numbers (1-32). The clinic's toothNumbering setting only changes how the
    // screens show and accept them (utils/toothNumbering.js); the API and the database never do.
    toothNumbers: Joi.array().items(Joi.number().integer().min(1).max(32)).unique(),
    performedBy: Joi.string().guid(),
    clinicalNotes: Joi.string().trim().max(5000).allow(null, ''),
    // Not .precision(2): with conversion on it silently rounds (10.999 -> 11.00) instead of rejecting.
    estimatedCost: Joi.number().min(0).max(99999999.99)
        .custom((value, helpers) => (Math.round(value * 100) / 100 === value ? value : helpers.error('number.precision', { limit: 2 }))),
    status: Joi.string().valid(...STATUSES)
};

const createTreatmentSchema = Joi.object({
    ...fields,
    patientHN: Joi.string().trim().max(50).required(),
    treatmentDate: fields.treatmentDate.required(),
    procedureCodes: fields.procedureCodes.required()
});

const updateTreatmentSchema = Joi.object(fields).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const listQuerySchema = Joi.object({
    patientHN: Joi.string().trim().max(50).required(),
    excludeInvoiced: Joi.boolean().truthy('true').falsy('false').default(false)
});

const dentistInclude = { model: User, as: 'dentist', attributes: USER_PUBLIC_ATTRIBUTES };

const assertAppointmentForPatient = async (appointmentId, patientHN) => {
    const appointment = await Appointment.findOne({
        where: { id: appointmentId, active: true },
        attributes: ['patientHN']
    });
    if (!appointment || appointment.patientHN !== patientHN) {
        throw badRequest('Validation failed', [
            { field: 'appointmentId', message: 'appointmentId must be an appointment of this patient' }
        ]);
    }
};

/** Only a planned treatment can be dated in the future; work in progress or done has already happened. */
const assertDateMatchesStatus = (treatmentDate, status) => {
    if (status !== 'planned' && treatmentDate > todayInClinic()) {
        throw badRequest('Validation failed', [
            { field: 'treatmentDate', message: 'treatmentDate cannot be in the future unless the treatment is planned', code: 'DATE_IN_FUTURE' }
        ]);
    }
};

/**
 * The performing dentist: required when the caller is not a dentist, the caller by default otherwise.
 */
const resolvePerformedBy = async (performedBy, user) => {
    if (!performedBy && user.role !== 'dentist') {
        throw badRequest('Validation failed', [
            { field: 'performedBy', message: 'performedBy (the dentist who performed the treatment) is required' }
        ]);
    }
    const dentistId = performedBy || user.userId;
    await assertActiveDentist(dentistId, { field: 'performedBy' });
    return dentistId;
};

exports.getTreatments = async (req, res) => {
    try {
        const { patientHN, excludeInvoiced } = validateInput(listQuerySchema, req.query);
        const where = { patientHN };
        if (excludeInvoiced) {
            where.invoiceId = null;
        }

        const treatments = await Treatment.findAll({
            where,
            include: [dentistInclude],
            order: [['treatmentDate', 'DESC'], ['created_at', 'DESC']]
        });

        res.json(treatments);
    } catch (error) {
        sendError(res, error, 'Failed to fetch treatments');
    }
};

exports.getTreatmentDetails = async (req, res) => {
    try {
        const treatment = await Treatment.findByPk(req.params.id, {
            include: [
                dentistInclude,
                { model: Patient, as: 'patient', attributes: ['firstName', 'lastName', 'hn'] }
            ]
        });
        if (!treatment) {
            throw notFound('Treatment not found');
        }
        res.json(treatment);
    } catch (error) {
        sendError(res, error, 'Failed to fetch treatment details', { id: req.params.id });
    }
};

exports.createTreatment = async (req, res) => {
    try {
        const value = validateInput(createTreatmentSchema, req.body);
        assertDateMatchesStatus(value.treatmentDate, value.status ?? 'planned');

        const patient = await Patient.findOne({ where: { hn: value.patientHN, active: true }, attributes: ['hn'] });
        if (!patient) {
            throw notFound('Patient not found');
        }
        if (value.appointmentId) {
            await assertAppointmentForPatient(value.appointmentId, value.patientHN);
        }
        const performedBy = await resolvePerformedBy(value.performedBy, req.user);
        const procedures = await resolveOfferedProcedures(value.procedureCodes);
        // No cost sent: the estimate is the sum of the procedures' current prices.
        const catalogueCost = toBaht(procedures.reduce((sum, procedure) => sum + toSatang(procedure.price), 0));

        const treatment = await Treatment.create({
            ...value,
            appointmentId: value.appointmentId ?? null,
            toothNumbers: value.toothNumbers ?? [],
            estimatedCost: value.estimatedCost ?? catalogueCost,
            status: value.status ?? 'planned',
            performedBy
        });

        logger.info('Treatment created', { id: treatment.id, hn: value.patientHN, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'treatment', entityId: treatment.id, after: treatment, metadata: { patientHN: value.patientHN } });
        res.status(201).json(treatment);
    } catch (error) {
        sendError(res, error, 'Failed to create treatment');
    }
};

exports.updateTreatment = async (req, res) => {
    try {
        const treatment = await Treatment.findByPk(req.params.id);
        if (!treatment) {
            throw notFound('Treatment not found');
        }

        const isManager = MANAGING_ROLES.includes(req.user.role);
        const isPerformingDentist = req.user.role === 'dentist' && req.user.userId === treatment.performedBy;
        if (!isManager && !isPerformingDentist) {
            throw forbidden('Only the dentist who performed this treatment, a manager or an admin can edit it');
        }

        const changes = validateInput(updateTreatmentSchema, req.body);
        if (changes.treatmentDate !== undefined || changes.status !== undefined) {
            assertDateMatchesStatus(changes.treatmentDate ?? treatment.treatmentDate, changes.status ?? treatment.status);
        }

        if (treatment.invoiceId && changes.estimatedCost !== undefined
            && Number(changes.estimatedCost) !== Number(treatment.estimatedCost)) {
            throw conflict('This treatment has already been invoiced; its cost can no longer be changed');
        }
        if (changes.appointmentId) {
            await assertAppointmentForPatient(changes.appointmentId, treatment.patientHN);
        }
        if (changes.procedureCodes) {
            // Codes already on the record stay valid even if the clinic has deactivated them since.
            await resolveOfferedProcedures(changes.procedureCodes, { allowedInactive: treatment.procedureCodes || [] });
        }
        if (changes.performedBy) {
            await assertActiveDentist(changes.performedBy, { field: 'performedBy' });
        }

        const before = snapshot(treatment);
        await treatment.update(changes);

        logger.info('Treatment updated', { id: treatment.id, userId: req.user.userId, fields: Object.keys(changes) });
        recordAudit(req, { action: 'UPDATE', entityType: 'treatment', entityId: treatment.id, before, after: treatment, fields: Object.keys(changes), metadata: { patientHN: treatment.patientHN } });
        res.json(treatment);
    } catch (error) {
        sendError(res, error, 'Failed to update treatment', { id: req.params.id });
    }
};
