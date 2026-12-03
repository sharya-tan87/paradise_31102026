const Joi = require('joi');
const { Appointment, sequelize, Sequelize } = require('../models');
const logger = require('../utils/logger');
const { dateOnly, time24h } = require('../utils/validation');
const { validateInput, badRequest, notFound, sendError } = require('../services/errors');
const { daysBetween } = require('../services/clinicCalendar');
const {
    appointmentIncludes,
    createAppointment: scheduleAppointment,
    updateAppointment: rescheduleAppointment
} = require('../services/appointmentService');

const { Op } = Sequelize;

const MAX_CALENDAR_RANGE_DAYS = 366;

const STATUSES = ['scheduled', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show'];

const fields = {
    patientHN: Joi.string().trim().max(50),
    appointmentDate: dateOnly,
    startTime: time24h,
    endTime: time24h,
    serviceType: Joi.string().trim().min(1).max(255),
    dentistId: Joi.string().guid({ version: 'uuidv4' }).allow(null),
    status: Joi.string().valid(...STATUSES),
    notes: Joi.string().trim().max(2000).allow(null, '')
};

const createAppointmentSchema = Joi.object({
    ...fields,
    patientHN: fields.patientHN.required(),
    appointmentDate: fields.appointmentDate.required(),
    startTime: fields.startTime.required(),
    endTime: fields.endTime.required(),
    serviceType: fields.serviceType.required()
});

// Unknown keys are rejected (Joi default), so clients cannot write other columns.
const updateAppointmentSchema = Joi.object(fields).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const calendarQuerySchema = Joi.object({
    start: dateOnly.required(),
    end: dateOnly.required(),
    dentistId: Joi.string().guid({ version: 'uuidv4' })
});

const loadWithIncludes = (id, transaction) =>
    Appointment.findByPk(id, { include: appointmentIncludes(), transaction });

const getCalendarAppointments = async (req, res) => {
    try {
        const { start, end, dentistId } = validateInput(calendarQuerySchema, req.query);
        const span = daysBetween(start, end);
        if (span < 0) {
            throw badRequest('Validation failed', [{ field: 'end', message: 'end must be on or after start' }]);
        }
        if (span > MAX_CALENDAR_RANGE_DAYS) {
            throw badRequest('Validation failed', [
                { field: 'end', message: `The range cannot exceed ${MAX_CALENDAR_RANGE_DAYS} days` }
            ]);
        }

        const where = { active: true, appointmentDate: { [Op.between]: [start, end] } };
        if (dentistId) {
            where.dentistId = dentistId;
        }

        const appointments = await Appointment.findAll({
            where,
            include: appointmentIncludes(),
            order: [['appointmentDate', 'ASC'], ['startTime', 'ASC']]
        });

        return res.status(200).json({ success: true, data: appointments });
    } catch (error) {
        return sendError(res, error, 'Failed to fetch appointments');
    }
};

const createAppointment = async (req, res) => {
    try {
        const value = validateInput(createAppointmentSchema, req.body);
        const appointment = await sequelize.transaction(async (transaction) => {
            const created = await scheduleAppointment(value, { userId: req.user.userId, transaction });
            return loadWithIncludes(created.id, transaction);
        });

        logger.info('Appointment created', { id: appointment.id, hn: appointment.patientHN, userId: req.user.userId });

        return res.status(201).json({ success: true, data: appointment });
    } catch (error) {
        return sendError(res, error, 'Failed to create appointment');
    }
};

const updateAppointment = async (req, res) => {
    try {
        const { id } = req.params;
        const changes = validateInput(updateAppointmentSchema, req.body);

        const appointment = await sequelize.transaction(async (transaction) => {
            const existing = await Appointment.findOne({
                where: { id, active: true },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!existing) {
                throw notFound('Appointment not found');
            }
            await rescheduleAppointment(existing, changes, { userId: req.user.userId, transaction });
            return loadWithIncludes(id, transaction);
        });

        logger.info('Appointment updated', { id, userId: req.user.userId, fields: Object.keys(changes) });

        return res.status(200).json({ success: true, data: appointment });
    } catch (error) {
        return sendError(res, error, 'Failed to update appointment', { id: req.params.id });
    }
};

const deleteAppointment = async (req, res) => {
    try {
        const { id } = req.params;
        const [updated] = await Appointment.update(
            { active: false, updatedBy: req.user.userId },
            { where: { id, active: true } }
        );
        if (!updated) {
            throw notFound('Appointment not found');
        }

        logger.info('Appointment deleted (soft)', { id, userId: req.user.userId });

        return res.status(200).json({ success: true, message: 'Appointment deleted successfully' });
    } catch (error) {
        return sendError(res, error, 'Failed to delete appointment', { id: req.params.id });
    }
};

module.exports = {
    getCalendarAppointments,
    createAppointment,
    updateAppointment,
    deleteAppointment
};
