const fs = require('fs');
const path = require('path');
const Joi = require('joi');
const {
    STATUS_CODES,
    resolveErrorCode,
    codeForMessage,
    codeForJoiDetail,
    isDatabaseUnavailable
} = require('../../utils/errorCodes');
const { withErrorCodes } = require('../../middleware/errorCodes');
const { toDetails, thaiPhone, dateOnly } = require('../../utils/validation');
const { passwordSchema } = require('../../utils/passwordGenerator');

const CODE_FORMAT = /^[A-Z][A-Z0-9_]*$/;
const STATUS_DEFAULTS = new Set(Object.values(STATUS_CODES));

describe('resolveErrorCode', () => {
    it.each([
        [409, 'Username already exists', 'USERNAME_TAKEN'],
        [409, 'Email already exists', 'EMAIL_TAKEN'],
        [409, 'This user has related records (appointments, treatments, ...). Deactivate the account instead.', 'USER_HAS_RELATED_RECORDS'],
        [503, 'Service temporarily unavailable', 'SERVICE_UNAVAILABLE'],
        [403, 'You are not allowed to reset the password of this user', 'USER_MANAGE_FORBIDDEN'],
        [409, 'This service is offered by 3 dentist profile(s). Deactivate it instead of deleting it.', 'SERVICE_IN_USE'],
        [409, 'The dentist already has an appointment from 09:00 to 09:30 on this date', 'APPOINTMENT_SLOT_TAKEN'],
        [500, 'Failed to list expenses', 'LOAD_FAILED'],
        [500, 'Failed to create expense', 'SAVE_FAILED'],
        [500, 'Failed to delete expense', 'DELETE_FAILED'],
        [500, 'Failed to generate P&L report', 'REPORT_FAILED'],
        [429, 'Too many booking requests from this device. Please try again later or call the clinic.', 'BOOKING_RATE_LIMITED']
    ])('%i "%s" -> %s', (status, message, code) => {
        expect(resolveErrorCode(status, message)).toBe(code);
    });

    it('falls back to the status for unknown messages, and never returns nothing', () => {
        expect(resolveErrorCode(404, 'Something new')).toBe('NOT_FOUND');
        expect(resolveErrorCode(500, undefined)).toBe('INTERNAL_ERROR');
        expect(resolveErrorCode(418, 'teapot')).toBe('BAD_REQUEST');
        expect(resolveErrorCode(599, 'odd')).toBe('INTERNAL_ERROR');
    });
});

describe('Joi validation details', () => {
    const schema = Joi.object({
        name: Joi.string().min(2).max(5).required(),
        email: Joi.string().email(),
        phone: thaiPhone,
        date: dateOnly,
        count: Joi.number().integer().max(10),
        kind: Joi.string().valid('a', 'b'),
        id: Joi.string().guid(),
        newPassword: passwordSchema
    });
    const detailsOf = (value) => toDetails(schema.validate(value, { abortEarly: false }).error);

    it('carry the field, the original message, a field-level code and the Joi rule', () => {
        const details = detailsOf({
            email: 'nope', phone: '123', date: '2026-02-30', count: 11, kind: 'z', id: 'x', newPassword: 'abc'
        });
        const byField = Object.fromEntries(details.map((detail) => [detail.field, detail]));

        expect(byField.name).toEqual({ field: 'name', message: 'name is required', code: 'FIELD_REQUIRED', type: 'any.required' });
        expect(byField.email.code).toBe('FIELD_INVALID_EMAIL');
        expect(byField.phone.code).toBe('FIELD_INVALID_PHONE');
        expect(byField.date.code).toBe('FIELD_INVALID_DATE');
        expect(byField.count).toMatchObject({ code: 'FIELD_TOO_LARGE', limit: 10 });
        expect(byField.kind.code).toBe('FIELD_INVALID_OPTION');
        expect(byField.id.code).toBe('FIELD_INVALID_ID');
        expect(byField.newPassword.code).toBe('PASSWORD_POLICY');
    });

    it('report length limits but never the rejected value', () => {
        const [detail] = detailsOf({ name: 'far too long' });
        expect(detail).toMatchObject({ field: 'name', code: 'FIELD_TOO_LONG', limit: 5 });
        expect(JSON.stringify(detail)).not.toContain('far too long');
    });

    it('maps unknown rule types to FIELD_INVALID', () => {
        expect(codeForJoiDetail({ type: 'something.new', path: ['x'], message: 'x is odd' })).toBe('FIELD_INVALID');
    });
});

describe('withErrorCodes (response middleware)', () => {
    it('adds a code and per-detail codes without touching the rest of the body', () => {
        const body = {
            success: false,
            message: 'Validation failed',
            details: [{ field: 'endDate', message: 'endDate must not be before startDate' }, { field: 'x', message: 'odd' }]
        };
        expect(withErrorCodes(400, body)).toEqual({
            success: false,
            code: 'VALIDATION_FAILED',
            message: 'Validation failed',
            details: [
                { field: 'endDate', message: 'endDate must not be before startDate', code: 'END_BEFORE_START' },
                { field: 'x', message: 'odd', code: 'FIELD_INVALID' }
            ]
        });
        expect(body.code).toBeUndefined();
    });

    it('keeps a code the sender set', () => {
        expect(withErrorCodes(409, { success: false, code: 'DUPLICATE_PATIENT', message: 'whatever' }).code).toBe('DUPLICATE_PATIENT');
    });

    it('leaves non-object bodies alone', () => {
        expect(withErrorCodes(500, 'plain')).toBe('plain');
        expect(withErrorCodes(400, [1, 2])).toEqual([1, 2]);
    });
});

describe('isDatabaseUnavailable', () => {
    it('recognises connection failures, also when wrapped', () => {
        expect(isDatabaseUnavailable(Object.assign(new Error('x'), { name: 'SequelizeConnectionRefusedError' }))).toBe(true);
        expect(isDatabaseUnavailable({ name: 'SequelizeDatabaseError', parent: { name: 'SequelizeConnectionError' } })).toBe(true);
        expect(isDatabaseUnavailable(Object.assign(new Error('x'), { name: 'SequelizeDatabaseError' }))).toBe(false);
        expect(isDatabaseUnavailable(null)).toBe(false);
    });
});

/**
 * Guards against drift: every literal error message sent by the controllers, middleware and
 * services must resolve to a specific code (not just the status default), so the frontend can
 * translate it. Add new messages to utils/errorCodes.js.
 */
describe('every literal error message in the source has a specific code', () => {
    const ROOT = path.join(__dirname, '..', '..');
    const files = ['controllers', 'middleware', 'services', 'routes']
        .flatMap((dir) => fs.readdirSync(path.join(ROOT, dir))
            .filter((file) => file.endsWith('.js'))
            .map((file) => path.join(ROOT, dir, file)));

    // Calls whose first string argument is a client-facing error message.
    const ERROR_CALL = /(?:\b(?:badRequest|forbidden|notFound|conflict|unauthorized)\(\s*(?:res,\s*(?:'[A-Z_]+',\s*)?)?|sendError\(\s*res,\s*\d{3},\s*|new (?:ServiceError|HttpError)\(\s*\d{3},\s*)'((?:[^'\\]|\\.)+)'(?:,\s*'([A-Z][A-Z0-9_]*)')?/g;
    // `message: '...'` inside a response with success: false or inside a details entry.
    const DETAIL_MESSAGE = /\{\s*field:\s*'[^']*',\s*message:\s*'((?:[^'\\]|\\.)+)'/g;
    const FAILURE_BODY = /success:\s*false,\s*(?:code:\s*'[A-Z_]+',\s*)?message:\s*'((?:[^'\\]|\\.)+)'/g;
    const CONSTANT = /const (?:INVALID_[A-Z_]+|[A-Z_]+_(?:MESSAGE|ERROR)) =\s*'((?:[^'\\]|\\.)+)';/g;

    const messages = new Map();
    files.forEach((file) => {
        const source = fs.readFileSync(file, 'utf8');
        [ERROR_CALL, DETAIL_MESSAGE, FAILURE_BODY].forEach((pattern) => {
            for (const match of source.matchAll(pattern)) {
                // A message raised with an explicit code (e.g. conflict(message, 'CODE')) needs no lookup.
                if (!match[2]) messages.set(match[1], path.relative(ROOT, file));
            }
        });
        if (/controllers[\\/](auth|admin)Controller/.test(file)) {
            for (const match of source.matchAll(CONSTANT)) messages.set(match[1], path.relative(ROOT, file));
        }
    });

    it('finds the messages to check', () => {
        expect(messages.size).toBeGreaterThan(40);
    });

    it.each([...messages.entries()])('"%s" (%s)', (message) => {
        const code = codeForMessage(message.replace(/\\'/g, "'"));
        expect(code).toMatch(CODE_FORMAT);
        expect(STATUS_DEFAULTS.has(code) && !['SERVICE_UNAVAILABLE', 'INTERNAL_ERROR', 'BAD_REQUEST', 'PAYLOAD_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'RATE_LIMITED'].includes(code)).toBe(false);
    });
});

/** The frontend translates codes from errors.codes.<CODE>; every code the API can send needs both languages. */
describe('every error code has a Thai and an English translation', () => {
    const ROOT = path.join(__dirname, '..', '..');
    const LOCALES = path.join(ROOT, '..', 'frontend', 'src', 'locales');
    const available = fs.existsSync(path.join(LOCALES, 'th.json'));
    const {
        MESSAGE_CODES, JOI_TYPE_CODES, DEFAULT_DETAIL_CODE, DATABASE_UNAVAILABLE_BODY
    } = require('../../utils/errorCodes');

    const codes = new Set([
        ...Object.values(STATUS_CODES), ...Object.values(MESSAGE_CODES), ...Object.values(JOI_TYPE_CODES),
        DEFAULT_DETAIL_CODE, DATABASE_UNAVAILABLE_BODY.code
    ]);
    // Codes written literally in the source (explicit `code:` values, pattern results, ...);
    // audit action names (`action: '...'`) are not error codes.
    const LITERAL = /(?<!action: )'([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)'/g;
    ['controllers', 'middleware', 'services', 'routes', 'utils'].forEach((dir) => {
        fs.readdirSync(path.join(ROOT, dir)).filter((file) => file.endsWith('.js')).forEach((file) => {
            const source = fs.readFileSync(path.join(ROOT, dir, file), 'utf8')
                .replace(/const (ACTIONS|ENTITY_TYPES)[\s\S]*?\]\);/g, '');
            for (const match of source.matchAll(LITERAL)) {
                // SQL function names and multer's internal error keys are not API codes.
                if (/^(DATE_FORMAT|CONVERT_TZ|JSON_CONTAINS|LIMIT_[A-Z_]+)$/.test(match[1])) continue;
                if (!/^(LOGIN_SUCCESS|LOGIN_FAILURE|LOGOUT_ALL|PASSWORD_CHANGE|PASSWORD_RESET|ROLE_CHANGE|STATUS_TOGGLE|PAYMENT_RECORDED|REPORT_GENERATED)$/.test(match[1])) {
                    codes.add(match[1]);
                }
            }
        });
    });
    ['USERNAME_TAKEN', 'EMAIL_TAKEN'].forEach((code) => codes.add(code));

    (available ? it.each : it.skip.each)(['th', 'en'])('%s', (language) => {
        const locale = JSON.parse(fs.readFileSync(path.join(LOCALES, `${language}.json`), 'utf8'));
        const missing = [...codes].filter((code) => typeof locale.errors?.codes?.[code] !== 'string');
        expect(missing).toEqual([]);
    });
});
