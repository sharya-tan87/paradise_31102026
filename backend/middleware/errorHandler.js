/**
 * Last-resort JSON responses for anything a route did not answer itself:
 * unknown routes (404) and errors passed to next() or thrown by middleware.
 * Every body follows the API error contract
 * `{ success: false, code, message, details? }` (codes: utils/errorCodes.js) and never carries internal error
 * text, SQL or stack traces; unexpected errors are logged in full instead.
 */
const multer = require('multer');
const logger = require('../utils/logger');
const { isDatabaseUnavailable, DATABASE_UNAVAILABLE_BODY } = require('../utils/errorCodes');

/** An error whose message is safe to send to the client. */
class HttpError extends Error {
    /**
     * @param {number} status
     * @param {string} message
     * @param {Array<{ field: string, message: string }>} [details]
     * @param {string} [code] machine-readable error code (utils/errorCodes.js)
     */
    constructor(status, message, details, code) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
        this.details = details;
        this.code = code;
    }
}

const BODY_PARSER_ERRORS = {
    'entity.parse.failed': [400, 'Malformed JSON in request body', 'MALFORMED_JSON'],
    'entity.too.large': [413, 'Request body is too large', 'PAYLOAD_TOO_LARGE'],
    'encoding.unsupported': [415, 'Unsupported request body encoding', 'UNSUPPORTED_MEDIA_TYPE'],
    'charset.unsupported': [415, 'Unsupported request body charset', 'UNSUPPORTED_MEDIA_TYPE'],
    'request.aborted': [400, 'Request was aborted by the client', 'BAD_REQUEST'],
    'request.size.invalid': [400, 'Request body size does not match Content-Length', 'BAD_REQUEST']
};

const MULTER_ERRORS = {
    LIMIT_FILE_SIZE: ['File is too large', 'FILE_TOO_LARGE'],
    LIMIT_FILE_COUNT: ['Too many files', 'TOO_MANY_FILES'],
    LIMIT_UNEXPECTED_FILE: ['Unexpected file field', 'UNEXPECTED_FILE']
};

const fieldDetails = (sequelizeError, code) =>
    sequelizeError.errors.map((item) => ({ field: item.path, message: item.message, code }));

/**
 * Maps an error to [status, message, details, code] for errors whose cause is
 * the request itself; returns null for unexpected (500) errors. A missing code
 * is filled in from the message by middleware/errorCodes.js.
 */
function classify(error) {
    if (BODY_PARSER_ERRORS[error.type]) {
        const [status, message, code] = BODY_PARSER_ERRORS[error.type];
        return [status, message, undefined, code];
    }
    if (error instanceof multer.MulterError) {
        const [message, code] = MULTER_ERRORS[error.code] || ['Invalid file upload', 'INVALID_FILE_UPLOAD'];
        return [400, message, undefined, code];
    }
    switch (error.name) {
        case 'SequelizeUniqueConstraintError':
            return [409, 'A record with the same unique value already exists', fieldDetails(error, 'DUPLICATE_VALUE'), 'DUPLICATE_VALUE'];
        case 'SequelizeValidationError':
            return [400, 'Validation failed', fieldDetails(error, 'FIELD_INVALID'), 'VALIDATION_FAILED'];
        case 'SequelizeForeignKeyConstraintError':
            return [409, 'The request conflicts with related records', undefined, 'RELATED_RECORDS_CONFLICT'];
        default:
            break;
    }
    const status = error.status || error.statusCode;
    if (Number.isInteger(status) && status >= 400 && status < 500 && error.expose !== false) {
        return [status, error.message, Array.isArray(error.details) ? error.details : undefined,
            typeof error.code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(error.code) ? error.code : undefined];
    }
    return null;
}

function notFoundHandler(req, res) {
    res.status(404).json({ success: false, code: 'ROUTE_NOT_FOUND', message: 'Route not found' });
}

// Express recognises error handlers by their four parameters.
function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (isDatabaseUnavailable(error)) {
        logger.error('Database unavailable', { method: req.method, path: req.originalUrl, error: error.message });
        return res.status(503).json({ ...DATABASE_UNAVAILABLE_BODY });
    }

    const known = classify(error);
    if (!known) {
        logger.error('Unhandled error', {
            method: req.method,
            path: req.originalUrl,
            error: error.message,
            stack: error.stack
        });
        return res.status(500).json({ success: false, code: 'INTERNAL_ERROR', message: 'Internal server error' });
    }

    const [status, message, details, code] = known;
    const body = { success: false, message };
    if (code) body.code = code;
    if (details && details.length > 0) body.details = details;
    return res.status(status).json(body);
}

module.exports = {
    HttpError,
    notFoundHandler,
    errorHandler
};
