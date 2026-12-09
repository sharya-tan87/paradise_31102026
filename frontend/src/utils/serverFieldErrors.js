/**
 * Puts a normalised API error (see services/api.js) onto React Hook Form fields.
 *
 *   error       { code, message, details: [{ field, message }] } (messages already localised)
 *   fields      form field names that can show an error
 *   setError    RHF setError
 *   codeFields  optional { CODE: fieldName }: a response-level code that belongs to one
 *               field (e.g. USERNAME_TAKEN -> username) uses the translated response message
 *
 * Returns { matched, unmatched }: whether any field received an error, and the details
 * that name no form field (show those with the page-level error).
 */
export const applyServerFieldErrors = (error, fields, setError, codeFields = {}) => {
    const assigned = new Set();
    const assign = (field, message) => {
        if (!field || !fields.includes(field) || assigned.has(field) || !message) return;
        setError(field, { type: 'server', message }, { shouldFocus: assigned.size === 0 });
        assigned.add(field);
    };

    assign(codeFields[error?.code], error?.message);
    const details = Array.isArray(error?.details) ? error.details : [];
    details.forEach((detail) => assign(detail?.field, detail?.message));

    return {
        matched: assigned.size > 0,
        unmatched: details.filter((detail) => !fields.includes(detail?.field)),
    };
};
