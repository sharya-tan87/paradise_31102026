/**
 * Errors raised by the clinical services and controllers, and the single place that turns them
 * into contract error responses: { success: false, message, details? }.
 */
const logger = require('../utils/logger');
const { toDetails } = require('../utils/validation');

class ServiceError extends Error {
    /**
     * @param {number} status HTTP status to respond with (400, 403, 404, 409 ...)
     * @param {string} message Human readable, safe to show to the client
     * @param {{ details?: Array<{field: string, message: string}>, code?: string }} [extra]
     */
    constructor(status, message, { details, code } = {}) {
        super(message);
        this.name = 'ServiceError';
        this.status = status;
        this.details = details;
        this.code = code;
    }
}

const badRequest = (message, details) => new ServiceError(400, message, { details });
const forbidden = (message) => new ServiceError(403, message);
const notFound = (message) => new ServiceError(404, message);
const conflict = (message) => new ServiceError(409, message);

/**
 * Validates `data` against a Joi schema (all errors reported) and returns the converted value,
 * or throws a 400 ServiceError carrying field details.
 */
const validateInput = (schema, data, options = {}) => {
    const { error, value } = schema.validate(data, { abortEarly: false, ...options });
    if (error) {
        throw badRequest('Validation failed', toDetails(error));
    }
    return value;
};

/**
 * Responds with the error's status and message for a ServiceError; anything else is logged and
 * answered with a generic 500 so no internal detail reaches the client.
 */
const sendError = (res, error, fallbackMessage, logContext = {}) => {
    if (error instanceof ServiceError) {
        const body = { success: false, message: error.message };
        if (error.code) body.code = error.code;
        if (error.details) body.details = error.details;
        return res.status(error.status).json(body);
    }
    logger.error(fallbackMessage, { ...logContext, error: error.message, stack: error.stack });
    return res.status(500).json({ success: false, message: fallbackMessage });
};

module.exports = {
    ServiceError,
    badRequest,
    forbidden,
    notFound,
    conflict,
    validateInput,
    sendError
};
