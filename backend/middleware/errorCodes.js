/**
 * Guarantees that every JSON error response carries a machine-readable `code`
 * (see utils/errorCodes.js), whichever controller, middleware or rate limiter
 * sent it. Mounted once, before any route, in app.js.
 *
 * For a response with status >= 400 whose body is a plain object:
 *   - `code` is kept when the sender set one, otherwise it is derived from the
 *     English `message` (or the status);
 *   - every entry of a `details` array gets a field-level `code` the same way
 *     (entries built from Joi errors already carry one, see utils/validation.js).
 * The rest of the body is untouched, so existing clients keep working.
 */
const { resolveErrorCode, codeForDetail } = require('../utils/errorCodes');

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value);

/** Returns the body with codes added (a shallow copy; the caller's object is not mutated). */
const withErrorCodes = (status, body) => {
    if (!isPlainObject(body)) return body;

    const coded = { ...body };
    if (typeof coded.code !== 'string' || coded.code.length === 0) {
        coded.code = resolveErrorCode(status, coded.message);
    }
    if (Array.isArray(coded.details)) {
        coded.details = coded.details.map((detail) => (
            isPlainObject(detail) && !detail.code ? { ...detail, code: codeForDetail(detail) } : detail
        ));
    }
    return coded;
};

const attachErrorCodes = (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => json(res.statusCode >= 400 ? withErrorCodes(res.statusCode, body) : body);
    next();
};

module.exports = {
    attachErrorCodes,
    withErrorCodes
};
