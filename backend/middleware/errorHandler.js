/**
 * Last-resort JSON responses for anything a route did not answer itself:
 * unknown routes (404) and errors passed to next() or thrown by middleware.
 * Every body follows the API error contract
 * `{ success: false, message, details? }` and never carries internal error
 * text, SQL or stack traces; unexpected errors are logged in full instead.
 */
const multer = require('multer');
const logger = require('../utils/logger');

/** An error whose message is safe to send to the client. */
class HttpError extends Error {
    /**
     * @param {number} status
     * @param {string} message
     * @param {Array<{ field: string, message: string }>} [details]
     */
    constructor(status, message, details) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
        this.details = details;
    }
}

const BODY_PARSER_ERRORS = {
    'entity.parse.failed': [400, 'Malformed JSON in request body'],
    'entity.too.large': [413, 'Request body is too large'],
    'encoding.unsupported': [415, 'Unsupported request body encoding'],
    'charset.unsupported': [415, 'Unsupported request body charset'],
    'request.aborted': [400, 'Request was aborted by the client'],
    'request.size.invalid': [400, 'Request body size does not match Content-Length']
};

const MULTER_MESSAGES = {
    LIMIT_FILE_SIZE: 'File is too large',
    LIMIT_FILE_COUNT: 'Too many files',
    LIMIT_UNEXPECTED_FILE: 'Unexpected file field'
};

const fieldDetails = (sequelizeError) =>
    sequelizeError.errors.map((item) => ({ field: item.path, message: item.message }));

/**
 * Maps an error to [status, message, details] for errors whose cause is the
 * request itself; returns null for unexpected (500) errors.
 */
function classify(error) {
    if (BODY_PARSER_ERRORS[error.type]) {
        const [status, message] = BODY_PARSER_ERRORS[error.type];
        return [status, message];
    }
    if (error instanceof multer.MulterError) {
        return [400, MULTER_MESSAGES[error.code] || 'Invalid file upload'];
    }
    switch (error.name) {
        case 'SequelizeUniqueConstraintError':
            return [409, 'A record with the same unique value already exists', fieldDetails(error)];
        case 'SequelizeValidationError':
            return [400, 'Validation failed', fieldDetails(error)];
        case 'SequelizeForeignKeyConstraintError':
            return [409, 'The request conflicts with related records'];
        default:
            break;
    }
    const status = error.status || error.statusCode;
    if (Number.isInteger(status) && status >= 400 && status < 500 && error.expose !== false) {
        return [status, error.message, Array.isArray(error.details) ? error.details : undefined];
    }
    return null;
}

function notFoundHandler(req, res) {
    res.status(404).json({ success: false, message: 'Route not found' });
}

// Express recognises error handlers by their four parameters.
function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    const known = classify(error);
    if (!known) {
        logger.error('Unhandled error', {
            method: req.method,
            path: req.originalUrl,
            error: error.message,
            stack: error.stack
        });
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }

    const [status, message, details] = known;
    const body = { success: false, message };
    if (details && details.length > 0) body.details = details;
    return res.status(status).json(body);
}

module.exports = {
    HttpError,
    notFoundHandler,
    errorHandler
};
