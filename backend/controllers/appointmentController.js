/**
 * Appointment Request Controller
 * Public booking requests, staff walk-in/manual requests, and the request queue
 * (listing, status changes, confirmation into a calendar appointment).
 */
const Joi = require('joi');
const { AppointmentRequest, Appointment, Patient, User, sequelize } = require('../models');
const { sendAppointmentNotificationEmail } = require('../services/emailService');
const { sendAppointmentConfirmationSMS } = require('../services/smsService');
const { booking } = require('../config/business');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { dateOnly, time24h, parsePagination, sendValidationError } = require('../utils/validation');
const { ServiceError, badRequest, conflict, notFound, validateInput, sendError } = require('../services/errors');
const { toMinutes, fromMinutes } = require('../services/clinicCalendar');
const { createPatientSchema, findPatientsByPhone, createPatient } = require('../services/patientService');
const {
    USER_PUBLIC_ATTRIBUTES,
    createAppointment,
    updateAppointment
} = require('../services/appointmentService');

const REQUEST_STATUSES = ['pending', 'contacted', 'confirmed', 'cancelled', 'completed'];

const listQuerySchema = Joi.object({
    status: Joi.string().valid(...REQUEST_STATUSES)
}).unknown(true);

const statusUpdateSchema = Joi.object({
    status: Joi.string().valid(...REQUEST_STATUSES).required(),
    patientHN: Joi.string().trim().max(50),
    // Validated against the patient schema once merged with the request's phone and email
    patientDetails: Joi.object().unknown(true),
    appointmentDetails: Joi.object({
        appointmentDate: dateOnly,
        startTime: time24h,
        endTime: time24h,
        dentistId: Joi.string().guid().allow(null)
    })
});

/**
 * Sends the clinic email and the patient SMS, then records which were delivered.
 * Runs after the response; failures are logged by the services and never reach the client.
 */
const sendNotifications = async (request) => {
    const [emailResult, smsResult] = await Promise.allSettled([
        sendAppointmentNotificationEmail(request),
        sendAppointmentConfirmationSMS(request)
    ]);
    const emailSent = emailResult.status === 'fulfilled' && emailResult.value === true;
    const smsSent = smsResult.status === 'fulfilled' && smsResult.value === true;

    await AppointmentRequest.update({ emailSent, smsSent }, { where: { requestId: request.requestId } });
    logger.info('Notification status updated', { requestId: request.requestId, emailSent, smsSent });
};

/** Stores a validated request, rejecting an identical pending one (same phone, date and time). */
const storeRequest = (value, req) => sequelize.transaction(async (transaction) => {
    const duplicate = await AppointmentRequest.findOne({
        where: {
            phone: value.phone,
            preferredDate: value.preferredDate,
            preferredTime: value.preferredTime,
            status: 'pending'
        },
        attributes: ['requestId'],
        transaction
    });
    if (duplicate) {
        throw conflict('An identical appointment request is already pending. We will contact you to confirm it.');
    }

    const requestId = await AppointmentRequest.generateRequestId({ transaction });
    return AppointmentRequest.create({
        requestId,
        name: value.name,
        phone: value.phone,
        email: value.email,
        preferredDate: value.preferredDate,
        preferredTime: value.preferredTime,
        serviceType: value.serviceType,
        notes: value.notes,
        status: 'pending',
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
    }, { transaction });
});

/**
 * POST /api/appointments/request (public). Body validated by validatePublicRequest.
 */
const createAppointmentRequest = async (req, res) => {
    try {
        const request = await storeRequest(req.body, req);
        logger.info('Appointment request created', { requestId: request.requestId, source: 'public' });

        sendNotifications(request.get({ plain: true })).catch((error) => {
            logger.error('Notification sending failed', { requestId: request.requestId, error: error.message });
        });

        return res.status(201).json({
            success: true,
            requestId: request.requestId,
            message: 'Appointment request received successfully. We will contact you within 24 hours to confirm.'
        });
    } catch (error) {
        return sendError(res, error, 'An error occurred while processing your request. Please try again later.');
    }
};

/**
 * POST /api/appointments/requests (staff). Walk-in or phone request entered by the clinic;
 * body validated by validateStaffRequest. No patient notifications are sent.
 */
const createStaffAppointmentRequest = async (req, res) => {
    try {
        const request = await storeRequest(req.body, req);
        logger.info('Appointment request created', {
            requestId: request.requestId,
            source: 'staff',
            userId: req.user.userId
        });
        recordAudit(req, { action: 'CREATE', entityType: 'appointment_request', entityId: request.requestId, after: { status: request.status }, fields: ['status'], metadata: { source: 'staff' } });

        return res.status(201).json({ success: true, requestId: request.requestId, data: request });
    } catch (error) {
        return sendError(res, error, 'Failed to create appointment request');
    }
};

/**
 * GET /api/appointments/:requestId
 */
const getAppointmentRequest = async (req, res) => {
    try {
        const request = await AppointmentRequest.findOne({ where: { requestId: req.params.requestId } });
        if (!request) {
            throw notFound('Appointment request not found');
        }
        return res.status(200).json({ success: true, data: request });
    } catch (error) {
        return sendError(res, error, 'An error occurred while fetching the appointment request', {
            requestId: req.params.requestId
        });
    }
};

/**
 * GET /api/appointments?status=&page=&limit=
 */
const listAppointmentRequests = async (req, res) => {
    try {
        const pagination = parsePagination(req.query, { maxLimit: 100 });
        if (pagination.error) {
            return sendValidationError(res, pagination.error);
        }
        const { page, limit, offset } = pagination.value;
        const { status } = validateInput(listQuerySchema, req.query);

        const { count, rows } = await AppointmentRequest.findAndCountAll({
            where: status ? { status } : {},
            order: [['created_at', 'DESC']],
            limit,
            offset,
            distinct: true,
            include: [{
                model: Appointment,
                as: 'appointment',
                required: false,
                include: [{ model: User, as: 'dentist', attributes: USER_PUBLIC_ATTRIBUTES }]
            }]
        });

        return res.status(200).json({
            success: true,
            data: rows,
            pagination: { total: count, page, limit, totalPages: Math.ceil(count / limit) }
        });
    } catch (error) {
        return sendError(res, error, 'An error occurred while fetching appointment requests');
    }
};

/** Converts a stored preferred time ('HH:mm', or legacy 'h:mm AM/PM') to 'HH:mm', or null. */
const toTime24h = (value) => {
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(String(value ?? '').trim());
    if (!match) {
        return null;
    }
    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const period = match[3]?.toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return hours < 24 && minutes < 60 ? fromMinutes(hours * 60 + minutes) : null;
};

const resolveSchedule = (request, details = {}) => {
    const startTime = details.startTime ?? toTime24h(request.preferredTime);
    if (!startTime) {
        throw badRequest('Validation failed', [
            { field: 'appointmentDetails.startTime', message: 'startTime is required for this request' }
        ]);
    }
    let endTime = details.endTime;
    if (!endTime) {
        const end = toMinutes(startTime) + booking.defaultAppointmentMinutes;
        if (end >= 24 * 60) {
            throw badRequest('Validation failed', [
                { field: 'appointmentDetails.endTime', message: 'endTime is required for this start time' }
            ]);
        }
        endTime = fromMinutes(end);
    }
    return {
        appointmentDate: details.appointmentDate ?? request.preferredDate,
        startTime,
        endTime,
        dentistId: details.dentistId ?? null
    };
};

/**
 * Finds the patient for a request being confirmed: the HN given by staff, else the single active
 * patient with the request's phone, else a new patient created from `patientDetails`.
 */
const resolvePatientHN = async (request, { patientHN, patientDetails }, transaction) => {
    if (patientHN) {
        const patient = await Patient.findOne({ where: { hn: patientHN, active: true }, attributes: ['hn'], transaction });
        if (!patient) {
            throw badRequest('Provided patient HN not found in system');
        }
        return patient.hn;
    }

    const matches = await findPatientsByPhone(request.phone, transaction);
    if (matches.length === 1) {
        return matches[0].hn;
    }
    if (!patientDetails) {
        if (matches.length > 1) {
            throw new ServiceError(400, 'Several patients share this phone number. Choose the patient (patientHN).', {
                code: 'PATIENT_AMBIGUOUS'
            });
        }
        throw new ServiceError(400, 'Patient record not found. Please provide details to create a new patient.', {
            code: 'PATIENT_REQUIRED'
        });
    }

    const [firstName, ...rest] = request.name.trim().split(/\s+/);
    const { force, ...data } = validateInput(createPatientSchema, {
        firstName,
        lastName: rest.join(' ') || '-',
        ...patientDetails,
        phone: request.phone,
        email: request.email
    }, { stripUnknown: true });
    const patient = await createPatient(data, { force, transaction });
    logger.info('Patient created from appointment request', { hn: patient.hn, requestId: request.requestId });
    return patient.hn;
};

const findLinkedAppointment = (request, transaction) =>
    request.appointmentId
        ? Appointment.findOne({
            where: { id: request.appointmentId, active: true },
            transaction,
            lock: transaction.LOCK.UPDATE
        })
        : null;

/**
 * Books the request into the calendar. Re-confirming keeps the existing appointment; confirming a
 * request whose appointment was cancelled or missed re-activates that appointment instead of adding another.
 * @returns {Promise<{ appointment: object, booked: boolean }>}
 */
const confirmRequest = async (request, body, { userId, transaction }) => {
    const linked = await findLinkedAppointment(request, transaction);
    if (linked && !['cancelled', 'no-show'].includes(linked.status)) {
        return { appointment: linked, booked: false };
    }

    if (linked) {
        const changes = { ...body.appointmentDetails, status: 'scheduled' };
        const appointment = await updateAppointment(linked, changes, { userId, transaction });
        return { appointment, booked: true };
    }

    const schedule = resolveSchedule(request, body.appointmentDetails);
    const patientHN = await resolvePatientHN(request, body, transaction);
    const appointment = await createAppointment({
        ...schedule,
        patientHN,
        serviceType: request.serviceType,
        status: 'scheduled',
        notes: request.notes || `Created from request ${request.requestId}`
    }, { userId, transaction });
    await request.update({ appointmentId: appointment.id }, { transaction });
    return { appointment, booked: true };
};

const cancelLinkedAppointment = async (request, { userId, transaction }) => {
    const linked = await findLinkedAppointment(request, transaction);
    if (!linked || ['cancelled', 'no-show'].includes(linked.status)) {
        return;
    }
    if (['in-progress', 'completed'].includes(linked.status)) {
        throw conflict(`The linked appointment is already ${linked.status} and cannot be cancelled`);
    }
    await linked.update({ status: 'cancelled', updatedBy: userId }, { transaction });
};

const LINKED_LABEL = { 'in-progress': 'in progress' };

/**
 * A request that is booked into the calendar cannot go back to pending/contacted, be completed
 * before the visit is, or be re-confirmed after the visit: the queue would contradict the calendar.
 */
const assertConsistentWithAppointment = async (request, status, transaction) => {
    const linked = await findLinkedAppointment(request, transaction);
    if (!linked) {
        return;
    }
    const label = LINKED_LABEL[linked.status] || linked.status;
    const open = ['scheduled', 'confirmed', 'in-progress'].includes(linked.status);
    if (['pending', 'contacted'].includes(status) && (open || linked.status === 'completed')) {
        throw conflict(
            `This request has an appointment that is ${label}. Cancel the request to release it.`,
            'APPOINTMENT_REQUEST_BOOKED'
        );
    }
    if (status === 'completed' && linked.status !== 'completed') {
        throw conflict(
            `The appointment for this request is ${label}. Complete the appointment in the calendar first.`,
            'APPOINTMENT_NOT_COMPLETED'
        );
    }
    if (status === 'confirmed' && linked.status === 'completed' && request.status !== 'confirmed') {
        throw conflict('The appointment for this request is already completed', 'APPOINTMENT_ALREADY_CLOSED');
    }
};

/**
 * PATCH /api/appointments/:requestId/status
 * Body: { status, patientHN?, patientDetails?, appointmentDetails? }.
 * Confirming creates (or re-activates) the calendar appointment and cancelling cancels it, in the
 * same transaction as the status change: either everything is saved or nothing is.
 * `appointmentCreated` is true when this call booked the appointment into the calendar.
 */
const updateAppointmentStatus = async (req, res) => {
    const { requestId } = req.params;
    try {
        const body = validateInput(statusUpdateSchema, req.body);
        const context = { userId: req.user.userId };

        const result = await sequelize.transaction(async (transaction) => {
            const request = await AppointmentRequest.findOne({
                where: { requestId },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!request) {
                throw notFound('Appointment request not found');
            }

            let booked = false;
            let appointment = null;
            if (body.status !== request.status) {
                await assertConsistentWithAppointment(request, body.status, transaction);
            }
            if (body.status === 'confirmed') {
                ({ appointment, booked } = await confirmRequest(request, body, { ...context, transaction }));
            } else if (body.status === 'cancelled') {
                await cancelLinkedAppointment(request, { ...context, transaction });
            }

            const previousStatus = request.status;
            await request.update({ status: body.status }, { transaction });
            return {
                previousStatus,
                booked,
                appointmentId: request.appointmentId,
                patientHN: appointment ? appointment.patientHN : null
            };
        });

        logger.info('Appointment request status updated', {
            requestId,
            status: body.status,
            appointmentId: result.appointmentId,
            userId: req.user.userId
        });
        recordAudit(req, {
            action: 'UPDATE',
            entityType: 'appointment_request',
            entityId: requestId,
            before: { status: result.previousStatus },
            after: { status: body.status, appointmentId: result.appointmentId },
            fields: ['status', ...(result.booked ? ['appointmentId'] : [])],
            metadata: { appointmentCreated: result.booked }
        });

        return res.status(200).json({
            success: true,
            message: 'Appointment status updated successfully',
            appointmentCreated: result.booked,
            data: {
                requestId,
                status: body.status,
                appointmentId: result.appointmentId,
                patientHN: result.patientHN
            }
        });
    } catch (error) {
        return sendError(res, error, 'An error occurred while updating the appointment status', { requestId });
    }
};

module.exports = {
    createAppointmentRequest,
    createStaffAppointmentRequest,
    getAppointmentRequest,
    listAppointmentRequests,
    updateAppointmentStatus
};
