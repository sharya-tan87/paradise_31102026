/**
 * Shared request-validation helpers.
 *
 * Stable exports (other controllers import these — do not rename or change their behaviour):
 *   thaiPhone          Joi schema: Thai mobile (10 digits) or landline (9 digits), dashes/spaces allowed
 *                      between digits. The validated value is the phone NORMALISED to digits only.
 *   normalisePhone(s)  Strips everything except digits ("081-234-5678" -> "0812345678").
 *   dateOnly           Joi schema: a real calendar date as a 'YYYY-MM-DD' string (stays a string).
 *   time24h            Joi schema: 'HH:mm' in 24-hour time.
 *   isDateOnly(s), isTime24h(s)    The same checks as plain predicates (for chained custom rules).
 *   parsePagination(query, { maxLimit, defaultLimit })
 *                      Returns { error, value: { page, limit, offset } }; error is null or an array of
 *                      { field, message } suitable for a 400 response's `details`.
 *   toDetails(joiError)            Converts a Joi error into [{ field, message, code, type, limit? }]:
 *                      code is the field-level error code (utils/errorCodes.js), type the Joi rule,
 *                      limit the rule's numeric limit (min/max rules only).
 *   sendValidationError(res, details, message?)
 *                      Sends the contract 400 body { success: false, message, details }.
 */
const Joi = require('joi');
const { codeForJoiDetail, limitForJoiDetail } = require('./errorCodes');

const normalisePhone = (value) => String(value ?? '').replace(/\D/g, '');

const isValidThaiPhone = (digits) =>
    /^0[689]\d{8}$/.test(digits) || /^0[2-7]\d{7}$/.test(digits);

const PHONE_FORMAT = /^\d(?:[-\s]?\d)+$/;

const thaiPhone = Joi.string()
    .trim()
    .max(20)
    .custom((value, helpers) => {
        const digits = normalisePhone(value);
        return PHONE_FORMAT.test(value) && isValidThaiPhone(digits) ? digits : helpers.error('phone.thai');
    })
    .messages({ 'phone.thai': '{{#label}} must be a Thai number, e.g. 081-234-5678 or 02-123-4567' });

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H = /^([01]\d|2[0-3]):[0-5]\d$/;

const isDateOnly = (value) => {
    if (typeof value !== 'string' || !DATE_ONLY.test(value)) {
        return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const isTime24h = (value) => typeof value === 'string' && TIME_24H.test(value);

const dateOnly = Joi.string()
    .custom((value, helpers) => (isDateOnly(value) ? value : helpers.error('date.only')))
    .messages({ 'date.only': '{{#label}} must be a valid date in YYYY-MM-DD format' });

const time24h = Joi.string()
    .custom((value, helpers) => (isTime24h(value) ? value : helpers.error('time.24h')))
    .messages({ 'time.24h': '{{#label}} must be a time in HH:mm (24-hour) format' });

// Several rules of one field can fail with the same custom message (e.g. the password
// policy's three patterns); each distinct field/message pair is reported once.
const toDetails = (joiError) => {
    const seen = new Set();
    return joiError.details
        .map((detail) => {
            const limit = limitForJoiDetail(detail);
            return {
                field: detail.path.join('.'),
                message: detail.message.replace(/"/g, ''),
                code: codeForJoiDetail(detail),
                type: detail.type,
                ...(limit !== undefined ? { limit } : {})
            };
        })
        .filter(({ field, message }) => {
            const key = `${field}\u0000${message}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

const sendValidationError = (res, details, message = 'Validation failed') =>
    res.status(400).json({ success: false, message, details });

const parsePagination = (query, { maxLimit = 100, defaultLimit = 20 } = {}) => {
    const schema = Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(maxLimit).default(Math.min(defaultLimit, maxLimit))
    });
    const { error, value } = schema.validate(
        { page: query.page, limit: query.limit },
        { abortEarly: false }
    );
    if (error) {
        return { error: toDetails(error), value: null };
    }
    return {
        error: null,
        value: { page: value.page, limit: value.limit, offset: (value.page - 1) * value.limit }
    };
};

module.exports = {
    thaiPhone,
    normalisePhone,
    dateOnly,
    time24h,
    isDateOnly,
    isTime24h,
    parsePagination,
    toDetails,
    sendValidationError
};
