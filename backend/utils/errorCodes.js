/**
 * Machine-readable error codes for API error responses.
 *
 * Every error body carries a stable `code` next to its English `message`, so the
 * frontend can show the error in the user's language (errors.codes.<CODE> in the
 * locale files) and fall back to the message when it does not know the code.
 * Validation `details` entries carry a field-level `code` (plus the Joi rule
 * `type` and a numeric `limit` where one applies).
 *
 * Codes are set in three ways, most specific first:
 *   1. explicitly where the error is raised (ServiceError / HttpError `code`,
 *      or a `code` property in the JSON body);
 *   2. from the English message, through MESSAGE_CODES / MESSAGE_PATTERNS below
 *      (this covers controllers that send plain `{ success: false, message }`);
 *   3. from the HTTP status (STATUS_CODES) when nothing more specific is known.
 * middleware/errorCodes.js applies 2 and 3 to every error response.
 *
 * Codes are part of the API contract: never rename one; add a new one instead.
 */

/** Response-level codes for a status when nothing more specific is known. */
const STATUS_CODES = Object.freeze({
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    405: 'METHOD_NOT_ALLOWED',
    409: 'CONFLICT',
    413: 'PAYLOAD_TOO_LARGE',
    415: 'UNSUPPORTED_MEDIA_TYPE',
    422: 'UNPROCESSABLE',
    429: 'RATE_LIMITED',
    500: 'INTERNAL_ERROR',
    502: 'SERVICE_UNAVAILABLE',
    503: 'SERVICE_UNAVAILABLE',
    504: 'SERVICE_UNAVAILABLE'
});

/** Exact English messages (response `message` or detail `message`) and their codes. */
const MESSAGE_CODES = Object.freeze({
    // Generic request handling
    'Validation failed': 'VALIDATION_FAILED',
    'Route not found': 'ROUTE_NOT_FOUND',
    'Internal server error': 'INTERNAL_ERROR',
    'Malformed JSON in request body': 'MALFORMED_JSON',
    'Request body is too large': 'PAYLOAD_TOO_LARGE',
    'Unsupported request body encoding': 'UNSUPPORTED_MEDIA_TYPE',
    'Unsupported request body charset': 'UNSUPPORTED_MEDIA_TYPE',
    'Request was aborted by the client': 'BAD_REQUEST',
    'Request body size does not match Content-Length': 'BAD_REQUEST',
    'File is too large': 'FILE_TOO_LARGE',
    'Too many files': 'TOO_MANY_FILES',
    'Unexpected file field': 'UNEXPECTED_FILE',
    'Invalid file upload': 'INVALID_FILE_UPLOAD',
    'Origin not allowed': 'CORS_ORIGIN_DENIED',
    'A record with the same unique value already exists': 'DUPLICATE_VALUE',
    'The request conflicts with related records': 'RELATED_RECORDS_CONFLICT',
    'Service temporarily unavailable': 'SERVICE_UNAVAILABLE',
    'Service temporarily unavailable. Please try again later or call the clinic.': 'SERVICE_UNAVAILABLE',
    'Too many requests. Please try again in a minute.': 'RATE_LIMITED',
    'id must be a valid UUID': 'FIELD_INVALID_ID',
    'Provide at least one field to update': 'NO_FIELDS_TO_UPDATE',

    // Authentication and sessions
    'Authentication required': 'AUTH_REQUIRED',
    'Token expired': 'TOKEN_EXPIRED',
    'Invalid token': 'TOKEN_INVALID',
    'Token has been revoked': 'TOKEN_REVOKED',
    'Session is no longer valid': 'SESSION_INVALID',
    'Access denied. Insufficient permissions.': 'ACCESS_DENIED',
    'Invalid username or password': 'INVALID_CREDENTIALS',
    'Username and password are required': 'CREDENTIALS_REQUIRED',
    'Username is required': 'FIELD_REQUIRED',
    'Password is required': 'FIELD_REQUIRED',
    'Refresh token required': 'REFRESH_TOKEN_REQUIRED',
    'Invalid refresh token': 'REFRESH_TOKEN_INVALID',
    'Refresh token must be a non-empty string': 'FIELD_REQUIRED',
    'Invalid or expired refresh token': 'REFRESH_TOKEN_INVALID',
    'An error occurred. Please try again later.': 'INTERNAL_ERROR',
    'Too many failed login attempts. Please try again in 15 minutes.': 'LOGIN_RATE_LIMITED',
    'Too many failed refresh attempts. Please try again later.': 'REFRESH_RATE_LIMITED',

    // Account self-service (registration, forgot / reset password)
    'Too many registration attempts. Please try again later.': 'REGISTER_RATE_LIMITED',
    'Too many password reset requests. Please try again later.': 'PASSWORD_RESET_RATE_LIMITED',
    'Too many failed password reset attempts. Please try again later.': 'PASSWORD_RESET_RATE_LIMITED',
    'This password reset link is invalid or has expired': 'RESET_TOKEN_INVALID',

    // Users and profiles
    'User not found': 'USER_NOT_FOUND',
    'Username already exists': 'USERNAME_TAKEN',
    'Username already taken': 'USERNAME_TAKEN',
    'Email already exists': 'EMAIL_TAKEN',
    'Email already taken': 'EMAIL_TAKEN',
    'Username or email already exists': 'USERNAME_OR_EMAIL_TAKEN',
    'Username or email already taken': 'USERNAME_OR_EMAIL_TAKEN',
    'You are not allowed to list users with this role': 'ROLE_NOT_ALLOWED',
    'You are not allowed to create a user with this role': 'ROLE_NOT_ALLOWED',
    'You are not allowed to assign this role': 'ROLE_NOT_ALLOWED',
    'You cannot change your own role': 'SELF_ROLE_CHANGE',
    'You cannot deactivate your own account': 'SELF_DEACTIVATE',
    'Change your own password from your profile': 'SELF_PASSWORD_RESET',
    'You cannot delete your own account': 'SELF_DELETE',
    'This user has related records (appointments, treatments, ...). Deactivate the account instead.': 'USER_HAS_RELATED_RECORDS',
    'You may only list dentists': 'DENTIST_LIST_ONLY',
    'You can only update your own profile': 'OWN_PROFILE_ONLY',
    'Current password is incorrect': 'CURRENT_PASSWORD_INCORRECT',
    'Image must be a JPEG, PNG or WebP file': 'INVALID_IMAGE_TYPE',
    'Only JPEG, PNG or WebP images are allowed': 'INVALID_IMAGE_TYPE',
    'Failed to update profile': 'SAVE_FAILED',

    // Patients
    'Patient not found': 'PATIENT_NOT_FOUND',
    'Provided patient HN not found in system': 'PATIENT_NOT_FOUND',
    'Several patients share this phone number. Choose the patient (patientHN).': 'PATIENT_AMBIGUOUS',
    'Patient record not found. Please provide details to create a new patient.': 'PATIENT_REQUIRED',
    'dateOfBirth cannot be in the future': 'DATE_IN_FUTURE',

    // Appointments and booking
    'Appointment request not found': 'APPOINTMENT_REQUEST_NOT_FOUND',
    'Appointment not found': 'APPOINTMENT_NOT_FOUND',
    'The appointment for this request is already completed': 'APPOINTMENT_ALREADY_CLOSED',
    'treatmentDate cannot be in the future unless the treatment is planned': 'DATE_IN_FUTURE',
    'An identical appointment request is already pending. We will contact you to confirm it.': 'APPOINTMENT_REQUEST_DUPLICATE',
    'An error occurred while processing your request. Please try again later.': 'INTERNAL_ERROR',
    'Too many booking requests from this device. Please try again later or call the clinic.': 'BOOKING_RATE_LIMITED',
    'No booking request matches this reference and phone number': 'REQUEST_NOT_FOUND',
    'Too many status lookups from this device. Please try again later.': 'STATUS_RATE_LIMITED',
    'endTime must be after startTime': 'END_BEFORE_START',
    'end must be on or after start': 'END_BEFORE_START',
    'startTime is required for this request': 'FIELD_REQUIRED',
    'endTime is required for this start time': 'FIELD_REQUIRED',
    'preferredDate must be from tomorrow onwards': 'BOOKING_DATE_TOO_SOON',
    'The clinic is closed on that day': 'CLINIC_CLOSED',
    "serviceType must be one of the clinic's services": 'FIELD_INVALID_OPTION',
    'workingHours.end must be after workingHours.start': 'END_BEFORE_START',

    // Treatments
    'Treatment not found': 'TREATMENT_NOT_FOUND',
    'Only the dentist who performed this treatment, a manager or an admin can edit it': 'TREATMENT_EDIT_FORBIDDEN',
    'This treatment has already been invoiced; its cost can no longer be changed': 'TREATMENT_ALREADY_INVOICED',
    'appointmentId must be an appointment of this patient': 'APPOINTMENT_NOT_OF_PATIENT',
    'performedBy (the dentist who performed the treatment) is required': 'FIELD_REQUIRED',

    // Invoices and payments
    'Invoice not found': 'INVOICE_NOT_FOUND',
    'One or more treatments do not exist or belong to another patient': 'INVOICE_TREATMENTS_INVALID',
    'Every treatment must exist and belong to the selected patient': 'INVOICE_TREATMENTS_INVALID',
    'One or more treatments have already been invoiced': 'TREATMENTS_ALREADY_INVOICED',
    'Discount cannot exceed the subtotal': 'DISCOUNT_EXCEEDS_SUBTOTAL',
    'Invoice is already fully paid': 'INVOICE_ALREADY_PAID',
    'Payment exceeds the outstanding balance': 'PAYMENT_EXCEEDS_BALANCE',
    'paymentDate cannot be in the future': 'DATE_IN_FUTURE',
    'paymentDate cannot be before the invoice date': 'PAYMENT_BEFORE_INVOICE_DATE',
    'dueDate must not be before the invoice date': 'DUE_DATE_BEFORE_INVOICE_DATE',
    'endDate must not be before startDate': 'END_BEFORE_START',

    // Services and dentist profiles
    'Service not found': 'SERVICE_NOT_FOUND',
    'Service with this name already exists': 'SERVICE_NAME_TAKEN',
    'Dentist profile not found': 'DENTIST_PROFILE_NOT_FOUND',
    'You can only edit your own dentist profile': 'DENTIST_PROFILE_FORBIDDEN',
    'User is not a dentist': 'USER_NOT_DENTIST',
    'One or more services do not exist': 'SERVICES_NOT_FOUND',
    'Procedure not found': 'PROCEDURE_NOT_FOUND',
    'A procedure with this code already exists': 'PROCEDURE_CODE_TAKEN',
    'Promotion not found': 'PROMOTION_NOT_FOUND',
    'Testimonial not found': 'TESTIMONIAL_NOT_FOUND',

    // Expenses and inventory
    'Expense not found': 'EXPENSE_NOT_FOUND',
    'Item not found': 'INVENTORY_ITEM_NOT_FOUND',
    'The resulting balance would be too large': 'FIELD_TOO_LARGE',
    'The counted quantity equals the current balance; nothing to adjust': 'ADJUSTMENT_UNCHANGED',
    'note is required for an adjustment': 'FIELD_REQUIRED',
    'receiptUrl must be an http or https URL': 'FIELD_INVALID_URL'
});

/** Messages with variable parts. Checked in order after MESSAGE_CODES. */
const MESSAGE_PATTERNS = Object.freeze([
    [/^(Username|Email) already exists$/, (match) => `${match[1].toUpperCase()}_TAKEN`],
    [/^You are not allowed to .+ this user$/, () => 'USER_MANAGE_FORBIDDEN'],
    [/^The linked appointment is already \w+ and cannot be cancelled$/, () => 'APPOINTMENT_ALREADY_CLOSED'],
    [/^The dentist already has an appointment from /, () => 'APPOINTMENT_SLOT_TAKEN'],
    [/^A patient with the same name, date of birth and phone already exists/, () => 'DUPLICATE_PATIENT'],
    [/^This procedure code is used by \d+ treatment/, () => 'PROCEDURE_CODE_IN_USE'],
    [/^This service is offered by \d+ dentist profile\(s\)/, () => 'SERVICE_IN_USE'],
    [/^\S+ must be an active dentist$/, () => 'DENTIST_NOT_ACTIVE'],
    [/^(Not enough stock|Cannot issue more than the \d+ in stock)/, () => 'INSUFFICIENT_STOCK'],
    [/^quantity cannot be edited/, () => 'QUANTITY_NOT_EDITABLE'],
    [/^\S+ must be valid JSON$/, () => 'FIELD_INVALID_JSON'],
    [/^The range cannot exceed \d+ days$/, () => 'RANGE_TOO_LONG'],
    [/^discount must be between 0 and /, () => 'DISCOUNT_EXCEEDS_SUBTOTAL'],
    [/^amount must not exceed the balance of /, () => 'PAYMENT_EXCEEDS_BALANCE'],
    [/^preferredDate must be within \d+ months$/, () => 'BOOKING_DATE_TOO_FAR'],
    [/^preferredTime must be between /, () => 'BOOKING_TIME_CLOSED'],
    [/^Password must be at least 8 characters/, () => 'PASSWORD_POLICY'],
    [/^Password must be at most \d+ bytes$/, () => 'FIELD_TOO_LONG'],
    [/^Username must be 3-50 characters/, () => 'USERNAME_FORMAT'],
    // Fallback messages of failed reads, writes and reports (sent with status 500)
    [/^(Failed to (fetch|list|load)|An error occurred while fetching)/, () => 'LOAD_FAILED'],
    [/^Failed to generate /, () => 'REPORT_FAILED'],
    [/^Failed to delete /, () => 'DELETE_FAILED'],
    [/^(Failed to |An error occurred while (updating|creating))/, () => 'SAVE_FAILED']
]);

/** Joi rule types (detail.type) and their field-level codes. */
const JOI_TYPE_CODES = Object.freeze({
    'any.required': 'FIELD_REQUIRED',
    'string.empty': 'FIELD_REQUIRED',
    'array.includesRequiredUnknowns': 'FIELD_REQUIRED',
    'object.missing': 'FIELD_REQUIRED',
    'object.with': 'FIELD_REQUIRED',
    'object.min': 'NO_FIELDS_TO_UPDATE',
    'object.unknown': 'FIELD_NOT_ALLOWED',
    'any.unknown': 'FIELD_NOT_ALLOWED',
    'any.only': 'FIELD_INVALID_OPTION',
    'any.invalid': 'FIELD_INVALID_OPTION',
    'string.min': 'FIELD_TOO_SHORT',
    'string.max': 'FIELD_TOO_LONG',
    'string.length': 'FIELD_INVALID_LENGTH',
    'array.min': 'FIELD_TOO_FEW',
    'array.max': 'FIELD_TOO_MANY',
    'array.unique': 'FIELD_DUPLICATE_ITEMS',
    'number.min': 'FIELD_TOO_SMALL',
    'number.greater': 'FIELD_TOO_SMALL',
    'number.positive': 'FIELD_TOO_SMALL',
    'number.max': 'FIELD_TOO_LARGE',
    'number.less': 'FIELD_TOO_LARGE',
    'number.base': 'FIELD_NOT_NUMBER',
    'number.integer': 'FIELD_NOT_INTEGER',
    'number.precision': 'FIELD_INVALID_PRECISION',
    'number.unsafe': 'FIELD_TOO_LARGE',
    'string.base': 'FIELD_INVALID',
    'boolean.base': 'FIELD_INVALID',
    'array.base': 'FIELD_INVALID',
    'object.base': 'FIELD_INVALID',
    'string.email': 'FIELD_INVALID_EMAIL',
    'string.guid': 'FIELD_INVALID_ID',
    'string.uri': 'FIELD_INVALID_URL',
    'string.uriCustomScheme': 'FIELD_INVALID_URL',
    'string.pattern.base': 'FIELD_INVALID_FORMAT',
    'string.pattern.name': 'FIELD_INVALID_FORMAT',
    'string.alphanum': 'FIELD_INVALID_FORMAT',
    'phone.thai': 'FIELD_INVALID_PHONE',
    'date.only': 'FIELD_INVALID_DATE',
    'date.base': 'FIELD_INVALID_DATE',
    'date.format': 'FIELD_INVALID_DATE',
    'date.future': 'DATE_IN_FUTURE',
    'date.max': 'DATE_IN_FUTURE',
    'date.tooEarly': 'BOOKING_DATE_TOO_SOON',
    'date.tooFar': 'BOOKING_DATE_TOO_FAR',
    'date.closed': 'CLINIC_CLOSED',
    'time.24h': 'FIELD_INVALID_TIME',
    'time.closed': 'BOOKING_TIME_CLOSED',
    'hours.order': 'END_BEFORE_START'
});

/** Joi rule types whose `limit` (a number) is worth passing to the client. */
const LIMIT_TYPES = new Set([
    'string.min', 'string.max', 'string.length', 'array.min', 'array.max',
    'number.min', 'number.max', 'number.greater', 'number.less', 'number.precision'
]);

const DEFAULT_DETAIL_CODE = 'FIELD_INVALID';

const PASSWORD_FIELD = /password/i;

// Sequelize errors that mean the database could not be reached (not that a query was wrong).
const DATABASE_UNAVAILABLE_ERRORS = new Set([
    'SequelizeConnectionError',
    'SequelizeConnectionRefusedError',
    'SequelizeConnectionTimedOutError',
    'SequelizeConnectionAcquireTimeoutError',
    'SequelizeHostNotFoundError',
    'SequelizeHostNotReachableError',
    'SequelizeAccessDeniedError',
    'SequelizeInvalidConnectionError'
]);

/** True when `error` (or its cause) says the database is unreachable. */
const isDatabaseUnavailable = (error) => Boolean(error) && (
    DATABASE_UNAVAILABLE_ERRORS.has(error.name)
    || (Boolean(error.parent) && DATABASE_UNAVAILABLE_ERRORS.has(error.parent.name))
);

/** Body of the 503 sent when the database is unreachable. */
const DATABASE_UNAVAILABLE_BODY = Object.freeze({
    success: false,
    code: 'DATABASE_UNAVAILABLE',
    message: 'Service temporarily unavailable'
});

/** The code of a known English message, or null. */
const codeForMessage = (message) => {
    if (typeof message !== 'string' || message.length === 0) return null;
    if (Object.prototype.hasOwnProperty.call(MESSAGE_CODES, message)) return MESSAGE_CODES[message];
    for (const [pattern, toCode] of MESSAGE_PATTERNS) {
        const match = message.match(pattern);
        if (match) return toCode(match);
    }
    return null;
};

/** The code for a response with this status and message (never null for status >= 400). */
const resolveErrorCode = (status, message) =>
    codeForMessage(message)
    || STATUS_CODES[status]
    || (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');

/**
 * Field-level code of one Joi validation detail. Password-policy failures get
 * PASSWORD_POLICY whatever rule of the policy failed (min length or pattern).
 */
const codeForJoiDetail = (detail) => {
    const field = Array.isArray(detail.path) ? detail.path.join('.') : '';
    if (PASSWORD_FIELD.test(field) && (detail.type === 'string.min' || detail.type.startsWith('string.pattern'))) {
        return 'PASSWORD_POLICY';
    }
    if (detail.type === 'string.pattern.base' && /^Username must be/.test(detail.message || '')) {
        return 'USERNAME_FORMAT';
    }
    return JOI_TYPE_CODES[detail.type] || codeForMessage(detail.message) || DEFAULT_DETAIL_CODE;
};

/** Numeric `limit` of a Joi detail for rules that have one (never the rejected value). */
const limitForJoiDetail = (detail) => {
    const limit = detail.context && detail.context.limit;
    return LIMIT_TYPES.has(detail.type) && typeof limit === 'number' && Number.isFinite(limit) ? limit : undefined;
};

/** Code of a hand-built `{ field, message }` detail. */
const codeForDetail = (detail) => codeForMessage(detail && detail.message) || DEFAULT_DETAIL_CODE;

module.exports = {
    STATUS_CODES,
    MESSAGE_CODES,
    MESSAGE_PATTERNS,
    JOI_TYPE_CODES,
    DEFAULT_DETAIL_CODE,
    codeForMessage,
    resolveErrorCode,
    codeForJoiDetail,
    limitForJoiDetail,
    codeForDetail,
    isDatabaseUnavailable,
    DATABASE_UNAVAILABLE_BODY
};
