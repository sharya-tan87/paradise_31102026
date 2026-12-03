const Joi = require('joi');
const { Patient, sequelize, Sequelize } = require('../models');
const logger = require('../utils/logger');
const { parsePagination, sendValidationError } = require('../utils/validation');
const { validateInput, notFound, sendError } = require('../services/errors');
const {
    createPatientSchema,
    updatePatientSchema,
    blankToNull,
    isSearchablePhone,
    createPatient: createPatientRecord
} = require('../services/patientService');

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
        const changes = blankToNull(validateInput(updatePatientSchema, req.body, { stripUnknown: true }));

        const patient = await sequelize.transaction(async (transaction) => {
            const existing = await Patient.findOne({
                where: { hn, active: true },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!existing) {
                throw notFound('Patient not found');
            }
            return existing.update(changes, { transaction });
        });

        logger.info('Patient updated', { hn, userId: req.user.userId, fields: Object.keys(changes) });

        return res.status(200).json({
            success: true,
            data: patient,
            message: 'Patient record updated successfully'
        });
    } catch (error) {
        return sendError(res, error, 'Failed to update patient record', { hn: req.params.hn });
    }
};

const deletePatient = async (req, res) => {
    try {
        const { hn } = req.params;
        const patient = await Patient.findOne({ where: { hn, active: true } });
        if (!patient) {
            throw notFound('Patient not found');
        }
        await patient.update({ active: false });

        logger.info('Patient deactivated', { hn, userId: req.user.userId });

        return res.status(200).json({
            success: true,
            message: 'Patient record deactivated successfully'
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
    deletePatient
};
