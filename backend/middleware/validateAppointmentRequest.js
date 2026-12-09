/**
 * Validation for appointment requests (public booking form and staff walk-in/manual requests).
 * On success `req.body` is replaced by the validated, normalised value.
 */
const Joi = require('joi');
const { booking, businessHours } = require('../config/business');
const {
    thaiPhone, dateOnly, time24h, isDateOnly, isTime24h, toDetails, sendValidationError
} = require('../utils/validation');
const { todayInClinic, addDays, addMonths, dayOfWeek, toMinutes } = require('../services/clinicCalendar');
const { SERVICE_NAME_MAX_LENGTH, resolveServiceType } = require('../services/bookableServices');
const logger = require('../utils/logger');

// The chained rules below also run when the format check failed; they skip such values.
const openingTime = (value, helpers) => {
    if (!isTime24h(value)) {
        return value;
    }
    const start = toMinutes(value);
    if (start < toMinutes(businessHours.open) || start + booking.slotMinutes > toMinutes(businessHours.close)) {
        return helpers.error('time.closed');
    }
    return value;
};

const bookableDate = ({ allowPast }) => (value, helpers) => {
    if (!isDateOnly(value)) {
        return value;
    }
    const today = todayInClinic();
    if (!allowPast && value < addDays(today, booking.minAdvanceDays)) {
        return helpers.error('date.tooEarly');
    }
    if (value > addMonths(today, booking.maxAdvanceMonths)) {
        return helpers.error('date.tooFar');
    }
    if (businessHours.closedDays.includes(dayOfWeek(value))) {
        return helpers.error('date.closed');
    }
    return value;
};

// Column limits: name 100, email 255, service_type 100 (= services.name).
// serviceType is checked against the clinic's services after the schema (see validateWith).
const buildSchema = ({ emailRequired, allowPast }) => {
    const email = Joi.string().trim().lowercase().email().max(255);
    return Joi.object({
        name: Joi.string().trim().min(2).max(100).required(),
        phone: thaiPhone.required(),
        email: emailRequired ? email.required() : email.allow(null, '').empty('').default(null),
        preferredDate: dateOnly.custom(bookableDate({ allowPast })).required(),
        preferredTime: time24h.custom(openingTime).required(),
        serviceType: Joi.string().trim().min(1).max(SERVICE_NAME_MAX_LENGTH).required(),
        notes: Joi.string().trim().max(booking.notesMaxLength).allow(null, '').empty('').default(null)
    }).messages({
        'date.tooEarly': 'preferredDate must be from tomorrow onwards',
        'date.tooFar': `preferredDate must be within ${booking.maxAdvanceMonths} months`,
        'date.closed': 'The clinic is closed on that day',
        'time.closed': `preferredTime must be between ${businessHours.open} and ${businessHours.close} (last slot ends at closing time)`
    });
};

const publicRequestSchema = buildSchema({ emailRequired: true, allowPast: false });
const staffRequestSchema = buildSchema({ emailRequired: false, allowPast: true });

const UNKNOWN_SERVICE = [{ field: 'serviceType', message: 'serviceType must be one of the clinic\'s services' }];

const validateWith = (schema) => async (req, res, next) => {
    const { error, value } = schema.validate(req.body ?? {}, { abortEarly: false, stripUnknown: true });
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    let serviceType;
    try {
        serviceType = await resolveServiceType(value.serviceType);
    } catch (lookupError) {
        logger.error('Service lookup for appointment request failed', { error: lookupError.message });
        return res.status(503).json({ success: false, message: 'Service temporarily unavailable. Please try again later or call the clinic.' });
    }
    if (!serviceType) {
        return sendValidationError(res, UNKNOWN_SERVICE);
    }

    req.body = { ...value, serviceType };
    return next();
};

module.exports = {
    validatePublicRequest: validateWith(publicRequestSchema),
    validateStaffRequest: validateWith(staffRequestSchema)
};
