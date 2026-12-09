/**
 * Public booking-request status lookup:
 *   POST /api/appointments/request/status  { requestId, phone }
 *
 * The caller must know both the request ID and the phone number it was made with. Unknown IDs
 * and wrong phone numbers get the same 404 REQUEST_NOT_FOUND, and the answer never contains the
 * requester's name, email, phone, notes, IP address or user agent. Rate limited per IP in
 * routes/appointmentRoutes.js.
 */
const crypto = require('crypto');
const Joi = require('joi');
const { AppointmentRequest, Appointment } = require('../models');
const { normalisePhone, toDetails, sendValidationError } = require('../utils/validation');
const { sendError } = require('../services/errors');

const REQUEST_NOT_FOUND = 'No booking request matches this reference and phone number';

// REQ-2026-00003 (older rows: REQ-2025-001); compared case-insensitively.
const REQUEST_ID_FORMAT = /^REQ-[A-Z0-9]{1,8}-[A-Z0-9]{1,8}$/i;

const lookupSchema = Joi.object({
    requestId: Joi.string().trim().max(20).pattern(REQUEST_ID_FORMAT).required(),
    phone: Joi.string().trim().max(20).pattern(/\d/).required()
});

/** Digits only, with the +66 country code written as the Thai trunk prefix 0. */
const phoneDigits = (value) => {
    const digits = normalisePhone(value);
    return digits.length === 11 && digits.startsWith('66') ? `0${digits.slice(2)}` : digits;
};

/** Constant-time equality of two phone numbers (digits only). */
const samePhone = (stored, given) => {
    const a = crypto.createHash('sha256').update(phoneDigits(stored)).digest();
    const b = crypto.createHash('sha256').update(phoneDigits(given)).digest();
    return phoneDigits(given).length > 0 && crypto.timingSafeEqual(a, b);
};

const toAppointment = (appointment) => (appointment && appointment.active
    ? {
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        status: appointment.status
    }
    : null);

exports.lookupRequestStatus = async (req, res) => {
    const { error, value } = lookupSchema.validate(req.body ?? {}, { abortEarly: false, stripUnknown: true });
    if (error) return sendValidationError(res, toDetails(error));

    try {
        const request = await AppointmentRequest.findOne({
            where: { requestId: value.requestId.toUpperCase() },
            attributes: ['requestId', 'phone', 'status', 'preferredDate', 'preferredTime', 'serviceType', 'created_at', 'appointmentId'],
            include: [{
                model: Appointment,
                as: 'appointment',
                required: false,
                attributes: ['appointmentDate', 'startTime', 'endTime', 'status', 'active']
            }]
        });

        if (!request || !samePhone(request.phone, value.phone)) {
            return res.status(404).json({ success: false, code: 'REQUEST_NOT_FOUND', message: REQUEST_NOT_FOUND });
        }

        return res.status(200).json({
            success: true,
            data: {
                requestId: request.requestId,
                status: request.status,
                preferredDate: request.preferredDate,
                preferredTime: request.preferredTime,
                serviceType: request.serviceType,
                createdAt: request.created_at ?? null,
                appointment: toAppointment(request.appointment)
            }
        });
    } catch (lookupError) {
        return sendError(res, lookupError, 'Failed to load the booking request status');
    }
};
