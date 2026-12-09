import i18n from '../i18n';

/**
 * Turns the server's machine-readable error codes into text in the active language.
 *
 *   response-level: errors.codes.<CODE>, else the server's message, else errors.generic
 *   details:        errors.codes.<detail.code> with {{field}} (errors.fieldNames.<field>)
 *                   and {{limit}}, else the server's detail message
 *
 * The server's English text stays available as `serverMessage` for logging and support.
 * normalizeError in services/api.js runs every API failure through localizeApiError, so
 * pages that show `error.message` / `error.details` get translated text without changes.
 */

const CODE_FORMAT = /^[A-Z][A-Z0-9_]*$/;

const hasKey = (key) => i18n.exists(key);

/** Label for an API field name ("expenseDate", "appointmentDetails.startTime"), localised. */
export const fieldLabel = (field) => {
    const name = String(field || '').split('.').pop();
    if (name && i18n.exists(`errors.fieldNames.${name}`)) return i18n.t(`errors.fieldNames.${name}`);
    return i18n.t('errors.fieldNames._default');
};

/** Localised text for an error code, or null when the code is unknown. */
export const messageForCode = (code, values = {}) => {
    if (typeof code !== 'string' || !CODE_FORMAT.test(code)) return null;
    const key = `errors.codes.${code}`;
    return hasKey(key) ? i18n.t(key, values) : null;
};

/** `{ field, message, code, limit }` -> the same detail with `message` localised. */
export const localizeDetail = (detail) => {
    if (!detail || typeof detail !== 'object') return detail;
    const values = { field: fieldLabel(detail.field) };
    if (typeof detail.limit === 'number') values.limit = detail.limit;
    const translated = messageForCode(detail.code, values);
    return translated
        ? { ...detail, message: translated, serverMessage: detail.message }
        : detail;
};

/**
 * Localised message for an API error body (or a normalised error):
 * code -> errors.codes.<CODE>; otherwise the server message; otherwise errors.generic.
 */
export const errorMessageFor = (error) => {
    if (!error) return i18n.t('errors.generic');
    if (typeof error === 'string') return error;
    return messageForCode(error.code)
        || (typeof error.message === 'string' && error.message)
        || i18n.t('errors.generic');
};

/** Localises a normalised `{ status, message, details, code }` error. */
export const localizeApiError = (error) => ({
    ...error,
    message: errorMessageFor(error),
    serverMessage: error.message,
    details: Array.isArray(error.details) ? error.details.map(localizeDetail) : []
});
