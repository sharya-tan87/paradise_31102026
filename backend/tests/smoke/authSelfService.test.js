const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed with an in-memory fake that evaluates the `where` clauses the code builds,
// so these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'auth-self-service-test-secret-0123456789';
process.env.JWT_REFRESH_SECRET = 'auth-self-service-test-refresh-secret-0123456789';

const { Op, UniqueConstraintError, Utils } = require('sequelize');
const app = require('../../app');
const {
    AuditLog, PasswordResetToken, RefreshToken, TokenBlacklist, User, sequelize
} = require('../../models');
const emailService = require('../../services/emailService');
const passwordReset = require('../../services/passwordResetService');
const logger = require('../../utils/logger');

afterAll(() => sequelize.close());

// ---------------------------------------------------------------------------------------------
// In-memory fake
// ---------------------------------------------------------------------------------------------

const OLD_PASSWORD = 'OldPassw0rd';
const NEW_PASSWORD = 'NewPassw0rd!';
const OLD_HASH = bcrypt.hashSync(OLD_PASSWORD, 4);

let users;
let refreshTokens;
let resetTokens;

const makeUser = (username, role, extra = {}) => ({
    id: crypto.randomUUID(), username, role, active: true,
    email: `${username}@example.com`, firstName: username, lastName: 'Test', imagePath: null,
    password_hash: OLD_HASH, failedLoginAttempts: 0, lockUntil: null, created_at: new Date('2026-01-01T00:00:00Z'),
    ...extra
});

let fixtures;
// The per-email reset limiter keeps state for the whole file: every test gets fresh addresses.
let run = 0;
const resetData = () => {
    run += 1;
    fixtures = {
        patient: makeUser('mai', 'patient', { email: `Mai.Jaidee.${run}@Example.com`, firstName: 'Mai' }),
        patient2: makeUser('anong', 'patient', { email: `anong.${run}@example.com` }),
        inactivePatient: makeUser('zed-off', 'patient', { active: false, email: 'off@example.com' }),
        staff: makeUser('desk', 'staff'),
        dentist: makeUser('drsmile', 'dentist'),
        manager: makeUser('boss', 'manager'),
        admin: makeUser('root', 'admin')
    };
    users = Object.values(fixtures);
    refreshTokens = [];
    resetTokens = [];
};

const matchesValue = (actual, condition) => {
    if (condition === null) return actual === null || actual === undefined;
    if (typeof condition !== 'object' || condition instanceof Date) return actual === condition;
    return Reflect.ownKeys(condition).every((op) => {
        const expected = condition[op];
        switch (op) {
            case Op.eq: return matchesValue(actual, expected);
            case Op.ne: return expected === null ? actual !== null && actual !== undefined : actual !== expected;
            case Op.in: return expected.includes(actual);
            case Op.gt: return actual > expected;
            case Op.gte: return actual >= expected;
            case Op.lt: return actual < expected;
            case Op.lte: return actual <= expected;
            default: throw new Error(`Fake where: unsupported operator ${String(op)}`);
        }
    });
};

const matches = (row, where = {}) => {
    if (where instanceof Utils.Where) {
        // sequelize.where(fn('LOWER', col('x')), value)
        expect(where.attribute.fn).toBe('LOWER');
        const column = where.attribute.args[0].col;
        return matchesValue(String(row[column] ?? '').toLowerCase(), where.logic);
    }
    return Reflect.ownKeys(where).every((key) => {
        if (key === Op.and) return where[key].every((clause) => matches(row, clause));
        if (key === Op.or) return where[key].some((clause) => matches(row, clause));
        return matchesValue(row[key], where[key]);
    });
};

const CREDENTIALS = ['password_hash', 'failedLoginAttempts', 'lockUntil'];

/** A model-instance-like view of a stored row (attributes applied like a real SELECT). */
const asInstance = (row, { attributes, withCredentials = false } = {}) => {
    const visible = Object.keys(row).filter((key) => (withCredentials || !CREDENTIALS.includes(key))
        && (!Array.isArray(attributes) || attributes.includes(key)));
    const instance = Object.fromEntries(visible.map((key) => [key, row[key]]));
    Object.defineProperties(instance, {
        validatePassword: { value: (password) => bcrypt.compare(password, row.password_hash) },
        update: {
            value: async (changes) => {
                Object.assign(row, changes);
                Object.keys(changes).forEach((key) => { instance[key] = changes[key]; });
                return instance;
            }
        },
        toJSON: { value: () => Object.fromEntries(visible.map((key) => [key, row[key]])) },
        get: { value: () => ({ ...instance }) }
    });
    return instance;
};

const sortBy = (rows, order = []) => [...rows].sort((a, b) => {
    for (const [column, direction] of order) {
        if (a[column] === b[column]) continue;
        const ascending = a[column] < b[column] ? -1 : 1;
        return direction === 'DESC' ? -ascending : ascending;
    }
    return 0;
});

const updateRows = (getRows) => async (changes, { where }) => {
    const hit = getRows().filter((row) => matches(row, where));
    hit.forEach((row) => Object.assign(row, changes));
    return [hit.length];
};

const stubModels = () => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(TokenBlacklist, 'blacklist').mockResolvedValue(undefined);

    const findOne = (withCredentials) => async (options = {}) => {
        const row = users.find((user) => matches(user, options.where));
        return row ? asInstance(row, { attributes: options.attributes, withCredentials }) : null;
    };
    const findByPk = (withCredentials) => async (id, options = {}) => {
        const row = users.find((user) => user.id === id);
        return row ? asInstance(row, { attributes: options.attributes, withCredentials }) : null;
    };
    jest.spyOn(User, 'findOne').mockImplementation(findOne(false));
    jest.spyOn(User, 'findByPk').mockImplementation(findByPk(false));
    jest.spyOn(User, 'scope').mockImplementation(() => ({ findOne: findOne(true), findByPk: findByPk(true) }));
    jest.spyOn(User, 'findAll').mockImplementation(async (options = {}) =>
        sortBy(users.filter((user) => matches(user, options.where)), options.order)
            .map((row) => asInstance(row, { attributes: options.attributes })));
    jest.spyOn(User, 'create').mockImplementation(async (values) => {
        // The unique indexes on Users are case-insensitive (utf8mb4_unicode_ci).
        const clash = users.find((user) => user.username.toLowerCase() === values.username.toLowerCase()
            || user.email.toLowerCase() === values.email.toLowerCase());
        if (clash) throw new UniqueConstraintError({ fields: { email: values.email } });
        const row = {
            // Like Sequelize, a column not given to create() is absent from the instance (no imagePath default).
            id: crypto.randomUUID(), failedLoginAttempts: 0, lockUntil: null, created_at: new Date(), ...values
        };
        users.push(row);
        return asInstance(row);
    });
    jest.spyOn(User, 'update').mockImplementation(updateRows(() => users));
    jest.spyOn(User, 'increment').mockImplementation(async (field, { where }) => {
        users.filter((user) => matches(user, where)).forEach((user) => { user[field] += 1; });
    });

    jest.spyOn(RefreshToken, 'create').mockImplementation(async (values) => {
        const row = { id: crypto.randomUUID(), isRevoked: false, ...values };
        refreshTokens.push(row);
        return row;
    });
    jest.spyOn(RefreshToken, 'findOne').mockImplementation(async ({ where }) =>
        refreshTokens.find((row) => matches(row, where)) ?? null);
    jest.spyOn(RefreshToken, 'update').mockImplementation(updateRows(() => refreshTokens));

    jest.spyOn(PasswordResetToken, 'create').mockImplementation(async (values) => {
        const row = { id: crypto.randomUUID(), usedAt: null, created_at: new Date(), ...values };
        resetTokens.push(row);
        return row;
    });
    jest.spyOn(PasswordResetToken, 'findOne').mockImplementation(async ({ where }) =>
        resetTokens.find((row) => matches(row, where)) ?? null);
    jest.spyOn(PasswordResetToken, 'update').mockImplementation(updateRows(() => resetTokens));
    jest.spyOn(PasswordResetToken, 'destroy').mockImplementation(async ({ where }) => {
        const before = resetTokens.length;
        resetTokens = resetTokens.filter((row) => !matches(row, where));
        return before - resetTokens.length;
    });

    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback({ LOCK: { UPDATE: 'UPDATE' } }));
};

let audit;
let sentEmails;
beforeEach(() => {
    resetData();
    stubModels();
    process.env.AUDIT_LOG = 'on';
    audit = jest.spyOn(AuditLog, 'create').mockImplementation(async (row) => row);
    sentEmails = jest.spyOn(emailService, 'sendPasswordResetEmail').mockResolvedValue({ sent: true, configured: true });
    process.env.APP_PUBLIC_URL = 'https://clinic.example/paradise_31102026/';
});

afterEach(() => {
    delete process.env.AUDIT_LOG;
    delete process.env.APP_PUBLIC_URL;
    jest.restoreAllMocks();
});

// Rate limiters keep state for the whole file: give each test its own client address.
let addressCounter = 0;
const newAddress = () => {
    addressCounter += 1;
    return `198.51.${Math.floor(addressCounter / 250)}.${(addressCounter % 250) + 1}`;
};
const post = (path, body, ip = newAddress()) => request(app).post(path).set('X-Forwarded-For', ip).send(body);

const bearer = (user) => `Bearer ${jwt.sign({ userId: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;

// recordAudit is fire-and-forget; let its promise settle before asserting.
const flush = () => new Promise((resolve) => setImmediate(resolve));

const auditRows = () => audit.mock.calls.map(([row]) => row);

const tokenFromLastEmail = () => {
    const { resetUrl } = sentEmails.mock.calls.at(-1)[0];
    return new URL(resetUrl).searchParams.get('token');
};

const requestResetToken = async (email) => {
    const response = await post('/api/auth/forgot-password', { email });
    expect(response.status).toBe(200);
    await passwordReset.whenIdle();
    return tokenFromLastEmail();
};

// ---------------------------------------------------------------------------------------------
// POST /api/auth/register
// ---------------------------------------------------------------------------------------------

const registration = (overrides = {}) => ({
    username: 'new.patient',
    email: 'New.Patient@Example.com',
    password: 'Str0ngPass',
    firstName: '  Somsri ',
    lastName: ' Dee  ',
    ...overrides
});

describe('POST /api/auth/register', () => {
    it('creates an active patient account and answers like login (201)', async () => {
        const response = await post('/api/auth/register', registration());

        expect(response.status).toBe(201);
        expect(response.body).toEqual({
            success: true,
            accessToken: expect.any(String),
            refreshToken: expect.any(String),
            user: {
                id: expect.any(String),
                username: 'new.patient',
                email: 'new.patient@example.com',
                role: 'patient',
                firstName: 'Somsri',
                lastName: 'Dee',
                imagePath: null
            }
        });

        const stored = users.find((user) => user.username === 'new.patient');
        expect(stored).toMatchObject({ role: 'patient', active: true, firstName: 'Somsri', lastName: 'Dee' });
        expect(stored.password_hash).not.toBe('Str0ngPass');
        expect(await bcrypt.compare('Str0ngPass', stored.password_hash)).toBe(true);
        expect(refreshTokens).toHaveLength(1);
        expect(refreshTokens[0].userId).toBe(stored.id);
        expect(jwt.verify(response.body.accessToken, process.env.JWT_SECRET)).toMatchObject({ userId: stored.id, role: 'patient' });

        const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${response.body.accessToken}`);
        expect(me.status).toBe(200);
        expect(me.body.user).toEqual({ userId: stored.id, username: 'new.patient', role: 'patient' });

        await flush();
        const rows = auditRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ action: 'CREATE', entityType: 'user', entityId: stored.id, actorId: stored.id, actorRole: 'patient' });
        expect(rows[0].changes.after).toEqual({ username: 'new.patient', role: 'patient', active: true });
        expect(JSON.stringify(rows[0])).not.toMatch(/password|Str0ngPass|\$2[aby]\$/i);
    });

    it('never creates anything but a patient: another role is rejected, role "patient" is accepted', async () => {
        for (const role of ['admin', 'manager', 'dentist', 'staff', 'ADMIN', '']) {
            const response = await post('/api/auth/register', registration({ username: `esc-${role || 'blank'}`, email: `esc-${role || 'blank'}@example.com`, role }));
            expect(response.status).toBe(400);
            expect(response.body.code).toBe('VALIDATION_FAILED');
            expect(response.body.details.map((detail) => detail.field)).toContain('role');
        }
        expect(User.create).not.toHaveBeenCalled();

        const ok = await post('/api/auth/register', registration({ role: 'patient', active: false, id: fixtures.admin.id, password_hash: 'x' }));
        expect(ok.status).toBe(201);
        expect(ok.body.user.role).toBe('patient');
        const [created] = User.create.mock.calls[0];
        expect(created).toEqual(expect.objectContaining({ role: 'patient', active: true }));
        expect(created.id).toBeUndefined();
        expect(created.password_hash).not.toBe('x');
    });

    it('409 USERNAME_TAKEN with a details entry on username', async () => {
        const response = await post('/api/auth/register', registration({ username: 'mai' }));
        expect(response.status).toBe(409);
        expect(response.body).toEqual({
            success: false,
            code: 'USERNAME_TAKEN',
            message: 'Username already taken',
            details: [{ field: 'username', message: 'Username already taken', code: 'USERNAME_TAKEN' }]
        });
        expect(User.create).not.toHaveBeenCalled();
    });

    it('409 EMAIL_TAKEN, comparing email case-insensitively', async () => {
        const response = await post('/api/auth/register', registration({ email: fixtures.patient.email.toUpperCase() }));
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('EMAIL_TAKEN');
        expect(response.body.details).toEqual([{ field: 'email', message: 'Email already taken', code: 'EMAIL_TAKEN' }]);
    });

    it('reports both clashing fields (code of the first: USERNAME_TAKEN)', async () => {
        const response = await post('/api/auth/register', registration({ username: 'mai', email: fixtures.patient2.email }));
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('USERNAME_TAKEN');
        expect(response.body.details.map((detail) => detail.code)).toEqual(['USERNAME_TAKEN', 'EMAIL_TAKEN']);
    });

    it('a concurrent registration that wins the unique index still gets 409 EMAIL_TAKEN', async () => {
        const create = User.create.getMockImplementation();
        User.create.mockImplementationOnce(async (values) => {
            users.push(makeUser('someone-else', 'patient', { email: values.email }));
            return create(values);
        });
        const response = await post('/api/auth/register', registration());
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('EMAIL_TAKEN');
        expect(refreshTokens).toHaveLength(0);
    });

    it('validates every field (400 with field codes)', async () => {
        const empty = await post('/api/auth/register', {});
        expect(empty.status).toBe(400);
        expect(empty.body.code).toBe('VALIDATION_FAILED');
        expect(empty.body.details.map((detail) => detail.field).sort())
            .toEqual(['email', 'firstName', 'lastName', 'password', 'username']);
        expect(empty.body.details.every((detail) => detail.code === 'FIELD_REQUIRED')).toBe(true);

        const bad = await post('/api/auth/register', registration({
            username: 'no spaces!', email: 'not-an-email', password: 'weakpass', firstName: '   ', lastName: 'x'.repeat(101)
        }));
        expect(bad.status).toBe(400);
        const codes = Object.fromEntries(bad.body.details.map((detail) => [detail.field, detail.code]));
        expect(codes).toEqual({
            username: 'USERNAME_FORMAT',
            email: 'FIELD_INVALID_EMAIL',
            password: 'PASSWORD_POLICY',
            firstName: 'FIELD_REQUIRED',
            lastName: 'FIELD_TOO_LONG'
        });

        const longEmail = await post('/api/auth/register', registration({ email: `${'a'.repeat(60)}@${'b'.repeat(40)}.com` }));
        expect(longEmail.status).toBe(400);
        expect(longEmail.body.details).toContainEqual(expect.objectContaining({ field: 'email', code: 'FIELD_TOO_LONG', limit: 100 }));
        expect(User.create).not.toHaveBeenCalled();
    });

    it('allows 5 attempts per address per hour, successful or not (429 REGISTER_RATE_LIMITED)', async () => {
        const ip = newAddress();
        const first = await post('/api/auth/register', registration(), ip);
        expect(first.status).toBe(201);
        for (let i = 0; i < 4; i += 1) {
            const response = await post('/api/auth/register', {}, ip);
            expect(response.status).toBe(400);
        }
        const limited = await post('/api/auth/register', registration({ username: 'later', email: 'later@example.com' }), ip);
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual({
            success: false,
            code: 'REGISTER_RATE_LIMITED',
            message: 'Too many registration attempts. Please try again later.'
        });

        const otherAddress = await post('/api/auth/register', registration({ username: 'later', email: 'later@example.com' }));
        expect(otherAddress.status).toBe(201);
    });
});

// ---------------------------------------------------------------------------------------------
// POST /api/auth/forgot-password
// ---------------------------------------------------------------------------------------------

const GENERIC_FORGOT_BODY = {
    success: true,
    message: 'If an account with that email exists, a link to reset the password has been sent.'
};

describe('POST /api/auth/forgot-password', () => {
    it('emails an active user a single-use link under the app base path, storing only the token hash', async () => {
        const before = Date.now();
        const response = await post('/api/auth/forgot-password', { email: `  ${fixtures.patient.email.toUpperCase()} ` });
        expect(response.status).toBe(200);
        expect(response.body).toEqual(GENERIC_FORGOT_BODY);

        await passwordReset.whenIdle();
        expect(sentEmails).toHaveBeenCalledTimes(1);
        const [{ to, displayName, resetUrl, expiresMinutes }] = sentEmails.mock.calls[0];
        expect(to).toBe(fixtures.patient.email);
        expect(displayName).toBe('Mai');
        expect(expiresMinutes).toBe(30);
        expect(resetUrl).toMatch(/^https:\/\/clinic\.example\/paradise_31102026\/reset-password\?token=[A-Za-z0-9_-]{43}$/);

        const token = tokenFromLastEmail();
        expect(resetTokens).toHaveLength(1);
        expect(resetTokens[0]).toMatchObject({
            userId: fixtures.patient.id,
            tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
            usedAt: null
        });
        expect(JSON.stringify(resetTokens)).not.toContain(token);
        const ttl = resetTokens[0].expiresAt.getTime() - before;
        expect(ttl).toBeGreaterThan(29 * 60 * 1000);
        expect(ttl).toBeLessThanOrEqual(30 * 60 * 1000 + 5000);
    });

    it('answers unknown and deactivated addresses exactly like a real one (no enumeration)', async () => {
        const known = await post('/api/auth/forgot-password', { email: fixtures.patient2.email });
        const unknown = await post('/api/auth/forgot-password', { email: 'nobody@example.com' });
        const inactive = await post('/api/auth/forgot-password', { email: 'off@example.com' });
        await passwordReset.whenIdle();

        for (const response of [known, unknown, inactive]) {
            expect(response.status).toBe(200);
            expect(response.body).toEqual(GENERIC_FORGOT_BODY);
        }
        expect(sentEmails).toHaveBeenCalledTimes(1);
        expect(sentEmails.mock.calls[0][0].to).toBe(fixtures.patient2.email);
        expect(resetTokens.map((row) => row.userId)).toEqual([fixtures.patient2.id]);
    });

    it('answers before the account lookup finishes (the work runs after the response)', async () => {
        let release;
        const lookup = User.findOne.getMockImplementation();
        User.findOne.mockImplementation((options) => new Promise((resolve) => { release = () => resolve(lookup(options)); }));

        const response = await post('/api/auth/forgot-password', { email: fixtures.patient2.email });
        expect(response.status).toBe(200);
        expect(sentEmails).not.toHaveBeenCalled();

        release();
        await passwordReset.whenIdle();
        expect(sentEmails).toHaveBeenCalledTimes(1);
    });

    it('still answers 200 when the background work fails', async () => {
        User.findOne.mockRejectedValue(new Error('db down'));
        const response = await post('/api/auth/forgot-password', { email: fixtures.patient2.email });
        expect(response.status).toBe(200);
        expect(response.body).toEqual(GENERIC_FORGOT_BODY);
        await passwordReset.whenIdle();
        expect(sentEmails).not.toHaveBeenCalled();
    });

    it('a new request invalidates the previous unused link', async () => {
        const first = await requestResetToken(fixtures.patient2.email);
        const second = await requestResetToken(fixtures.patient2.email);
        expect(second).not.toBe(first);
        expect(resetTokens).toHaveLength(1);

        const stale = await post('/api/auth/reset-password', { token: first, password: NEW_PASSWORD });
        expect(stale.status).toBe(400);
        expect(stale.body.code).toBe('RESET_TOKEN_INVALID');
        const fresh = await post('/api/auth/reset-password', { token: second, password: NEW_PASSWORD });
        expect(fresh.status).toBe(200);
    });

    it('rejects a malformed email with 400 (reveals nothing about accounts)', async () => {
        const response = await post('/api/auth/forgot-password', { email: 'not-an-email' });
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('VALIDATION_FAILED');
        expect(response.body.details[0]).toMatchObject({ field: 'email', code: 'FIELD_INVALID_EMAIL' });
    });

    describe('reset link in the log when SMTP is not configured', () => {
        const linkLogs = (spy) => spy.mock.calls.filter(([message]) => /reset link/i.test(message));
        let savedEnv;
        beforeEach(() => {
            savedEnv = { NODE_ENV: process.env.NODE_ENV, SMTP_HOST: process.env.SMTP_HOST, SMTP_USER: process.env.SMTP_USER };
            delete process.env.SMTP_HOST;
            delete process.env.SMTP_USER;
        });
        afterEach(() => {
            Object.entries(savedEnv).forEach(([key, value]) => {
                if (value === undefined) delete process.env[key];
                else process.env[key] = value;
            });
        });

        it('is logged at info level outside production', async () => {
            const info = jest.spyOn(logger, 'info');
            const token = await requestResetToken(fixtures.patient2.email);
            const [[, meta]] = linkLogs(info);
            expect(meta).toEqual({ userId: fixtures.patient2.id, resetUrl: `https://clinic.example/paradise_31102026/reset-password?token=${token}` });
        });

        it('is never logged in production', async () => {
            process.env.NODE_ENV = 'production';
            const spies = ['info', 'warn', 'error', 'debug', 'log'].map((level) => jest.spyOn(logger, level));
            const token = await requestResetToken(fixtures.patient2.email);
            spies.forEach((spy) => {
                expect(JSON.stringify(spy.mock.calls)).not.toContain(token);
            });
        });

        it('is never logged when SMTP is configured', async () => {
            process.env.SMTP_HOST = 'smtp.example';
            process.env.SMTP_USER = 'mailer';
            const info = jest.spyOn(logger, 'info');
            const token = await requestResetToken(fixtures.patient2.email);
            expect(JSON.stringify(info.mock.calls)).not.toContain(token);
        });
    });

    it('builds the link from ADMIN_URL when APP_PUBLIC_URL is not set', async () => {
        delete process.env.APP_PUBLIC_URL;
        const saved = process.env.ADMIN_URL;
        process.env.ADMIN_URL = 'http://localhost:5173/paradise_31102026';
        try {
            await requestResetToken(fixtures.patient2.email);
            expect(sentEmails.mock.calls[0][0].resetUrl).toMatch(/^http:\/\/localhost:5173\/paradise_31102026\/reset-password\?token=/);
        } finally {
            if (saved === undefined) delete process.env.ADMIN_URL;
            else process.env.ADMIN_URL = saved;
        }
    });

    it('allows 5 requests per address per 15 minutes (429 PASSWORD_RESET_RATE_LIMITED)', async () => {
        const ip = newAddress();
        for (let i = 0; i < 5; i += 1) {
            const response = await post('/api/auth/forgot-password', { email: `flood${i}@example.com` }, ip);
            expect(response.status).toBe(200);
        }
        const limited = await post('/api/auth/forgot-password', { email: 'flood9@example.com' }, ip);
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual({
            success: false,
            code: 'PASSWORD_RESET_RATE_LIMITED',
            message: 'Too many password reset requests. Please try again later.'
        });
        await passwordReset.whenIdle();
    });

    it('allows 3 requests per email per hour from any address, whether or not it has an account', async () => {
        for (const email of [fixtures.patient2.email, `ghost.${run}@example.com`]) {
            for (let i = 0; i < 3; i += 1) {
                const response = await post('/api/auth/forgot-password', { email: i === 1 ? email.toUpperCase() : email });
                expect(response.status).toBe(200);
            }
            const limited = await post('/api/auth/forgot-password', { email });
            expect(limited.status).toBe(429);
            expect(limited.body.code).toBe('PASSWORD_RESET_RATE_LIMITED');
        }
        await passwordReset.whenIdle();
        expect(sentEmails).toHaveBeenCalledTimes(3);
    });
});

// ---------------------------------------------------------------------------------------------
// POST /api/auth/reset-password
// ---------------------------------------------------------------------------------------------

describe('POST /api/auth/reset-password', () => {
    const login = (username, password) => post('/api/auth/login', { username, password });

    it('sets the new password, ends every session, clears a lockout and audits it', async () => {
        const session = await login('mai', OLD_PASSWORD);
        expect(session.status).toBe(200);
        fixtures.patient.failedLoginAttempts = 3;
        fixtures.patient.lockUntil = new Date(Date.now() + 60 * 60 * 1000);

        const token = await requestResetToken(fixtures.patient.email.toLowerCase());
        const response = await post('/api/auth/reset-password', { token, password: NEW_PASSWORD });
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ success: true, message: 'Your password has been reset. Please sign in with your new password.' });

        expect(await bcrypt.compare(NEW_PASSWORD, fixtures.patient.password_hash)).toBe(true);
        expect(fixtures.patient).toMatchObject({ failedLoginAttempts: 0, lockUntil: null });
        expect(refreshTokens.filter((row) => row.userId === fixtures.patient.id).every((row) => row.isRevoked)).toBe(true);
        expect(resetTokens[0].usedAt).toBeInstanceOf(Date);

        // The refresh token issued before the reset no longer works.
        const refresh = await post('/api/auth/refresh', { refreshToken: session.body.refreshToken });
        expect(refresh.status).toBe(401);

        const oldLogin = await login('mai', OLD_PASSWORD);
        expect(oldLogin.status).toBe(401);
        const newLogin = await login('mai', NEW_PASSWORD);
        expect(newLogin.status).toBe(200);
        expect(newLogin.body.user.role).toBe('patient');

        await flush();
        const resetAudit = auditRows().filter((row) => row.action === 'PASSWORD_RESET');
        expect(resetAudit).toHaveLength(1);
        expect(resetAudit[0]).toMatchObject({ entityType: 'user', entityId: fixtures.patient.id, actorId: fixtures.patient.id });
        expect(resetAudit[0].changes.metadata).toEqual({ method: 'email_link', revokedSessions: 1 });
        expect(JSON.stringify(auditRows())).not.toContain(NEW_PASSWORD);
        expect(JSON.stringify(auditRows())).not.toContain(token);
    });

    it('a link works only once', async () => {
        const token = await requestResetToken(fixtures.patient2.email);
        expect((await post('/api/auth/reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);

        const again = await post('/api/auth/reset-password', { token, password: 'AnotherPassw0rd' });
        expect(again.status).toBe(400);
        expect(again.body).toEqual({
            success: false,
            code: 'RESET_TOKEN_INVALID',
            message: 'This password reset link is invalid or has expired'
        });
        expect(await bcrypt.compare(NEW_PASSWORD, fixtures.patient2.password_hash)).toBe(true);
    });

    it('an expired link is rejected (400 RESET_TOKEN_INVALID) and the password is unchanged', async () => {
        const token = await requestResetToken(fixtures.patient2.email);
        resetTokens[0].expiresAt = new Date(Date.now() - 1000);
        const response = await post('/api/auth/reset-password', { token, password: NEW_PASSWORD });
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('RESET_TOKEN_INVALID');
        expect(fixtures.patient2.password_hash).toBe(OLD_HASH);
    });

    it('rejects unknown tokens and tokens of deactivated accounts', async () => {
        const unknown = await post('/api/auth/reset-password', { token: crypto.randomBytes(32).toString('base64url'), password: NEW_PASSWORD });
        expect(unknown.status).toBe(400);
        expect(unknown.body.code).toBe('RESET_TOKEN_INVALID');

        const garbage = await post('/api/auth/reset-password', { token: 'not a token', password: NEW_PASSWORD });
        expect(garbage.status).toBe(400);
        expect(garbage.body.code).toBe('RESET_TOKEN_INVALID');

        const token = await requestResetToken(fixtures.patient2.email);
        fixtures.patient2.active = false;
        const inactive = await post('/api/auth/reset-password', { token, password: NEW_PASSWORD });
        expect(inactive.status).toBe(400);
        expect(inactive.body.code).toBe('RESET_TOKEN_INVALID');
        expect(fixtures.patient2.password_hash).toBe(OLD_HASH);
    });

    it('validates the body before touching the token (a weak password does not use up the link)', async () => {
        const token = await requestResetToken(fixtures.patient2.email);
        const weak = await post('/api/auth/reset-password', { token, password: 'short' });
        expect(weak.status).toBe(400);
        expect(weak.body.code).toBe('VALIDATION_FAILED');
        expect(weak.body.details).toEqual([expect.objectContaining({ field: 'password', code: 'PASSWORD_POLICY' })]);
        expect(resetTokens[0].usedAt).toBeNull();

        const missing = await post('/api/auth/reset-password', { password: NEW_PASSWORD });
        expect(missing.status).toBe(400);
        expect(missing.body.details).toEqual([expect.objectContaining({ field: 'token', code: 'FIELD_REQUIRED' })]);

        expect((await post('/api/auth/reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);
    });

    it('limits failed attempts per address (429 PASSWORD_RESET_RATE_LIMITED); successes do not count', async () => {
        const ip = newAddress();
        const token = await requestResetToken(fixtures.patient2.email);
        expect((await post('/api/auth/reset-password', { token, password: NEW_PASSWORD }, ip)).status).toBe(200);
        for (let i = 0; i < 10; i += 1) {
            const response = await post('/api/auth/reset-password', { token: crypto.randomBytes(32).toString('base64url'), password: NEW_PASSWORD }, ip);
            expect(response.status).toBe(400);
        }
        const limited = await post('/api/auth/reset-password', { token: 'x', password: NEW_PASSWORD }, ip);
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual({
            success: false,
            code: 'PASSWORD_RESET_RATE_LIMITED',
            message: 'Too many failed password reset attempts. Please try again later.'
        });
    });
});

// ---------------------------------------------------------------------------------------------
// PATCH /api/users/:id/profile — changing one's own password as a patient
// ---------------------------------------------------------------------------------------------

describe('PATCH /api/users/:id/profile (patient changes own password)', () => {
    const patch = (user, body, id = user.id) => request(app)
        .patch(`/api/users/${id}/profile`)
        .set('Authorization', bearer(user))
        .send(body);

    it('changes the password, ends every session and returns the profile', async () => {
        const session = await post('/api/auth/login', { username: 'mai', password: OLD_PASSWORD });
        const response = await patch(fixtures.patient, { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD });

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            message: 'Profile updated successfully',
            id: fixtures.patient.id,
            username: 'mai',
            email: fixtures.patient.email,
            role: 'patient',
            firstName: 'Mai',
            lastName: 'Test',
            imagePath: null,
            created_at: '2026-01-01T00:00:00.000Z'
        });
        expect(await bcrypt.compare(NEW_PASSWORD, fixtures.patient.password_hash)).toBe(true);
        expect(refreshTokens.every((row) => row.isRevoked)).toBe(true);
        // The access token used for the change is revoked too: the client must sign in again.
        expect(TokenBlacklist.blacklist).toHaveBeenCalledTimes(1);
        expect((await post('/api/auth/refresh', { refreshToken: session.body.refreshToken })).status).toBe(401);

        await flush();
        expect(auditRows().map((row) => row.action)).toContain('PASSWORD_CHANGE');
    });

    it('wrong current password -> 400 CURRENT_PASSWORD_INCORRECT on currentPassword', async () => {
        const response = await patch(fixtures.patient, { currentPassword: 'Wrong-passw0rd', newPassword: NEW_PASSWORD });
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            success: false,
            code: 'VALIDATION_FAILED',
            message: 'Validation failed',
            details: [{ field: 'currentPassword', message: 'Current password is incorrect', code: 'CURRENT_PASSWORD_INCORRECT' }]
        });
        expect(fixtures.patient.password_hash).toBe(OLD_HASH);
    });

    it('weak new password -> PASSWORD_POLICY; missing current password -> FIELD_REQUIRED', async () => {
        const weak = await patch(fixtures.patient, { currentPassword: OLD_PASSWORD, newPassword: 'weak' });
        expect(weak.status).toBe(400);
        expect(weak.body.details).toEqual([expect.objectContaining({ field: 'newPassword', code: 'PASSWORD_POLICY' })]);

        const missing = await patch(fixtures.patient, { newPassword: NEW_PASSWORD });
        expect(missing.status).toBe(400);
        // Existing behaviour of the profile schema's .with() rule: the detail names no field.
        expect(missing.body.details).toEqual([expect.objectContaining({
            field: '', code: 'FIELD_REQUIRED', message: 'newPassword missing required peer currentPassword'
        })]);
    });

    it("another user's profile -> 403 OWN_PROFILE_ONLY", async () => {
        const response = await patch(fixtures.patient, { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }, fixtures.patient2.id);
        expect(response.status).toBe(403);
        expect(response.body.code).toBe('OWN_PROFILE_ONLY');
    });
});

// ---------------------------------------------------------------------------------------------
// GET /api/users?role=patient — portal accounts for staff and dentists
// ---------------------------------------------------------------------------------------------

describe('GET /api/users?role=patient', () => {
    const list = (user, query) => request(app).get(`/api/users${query}`).set('Authorization', bearer(user));

    it('staff get the active patient accounts with only id, username, firstName, lastName, email, by username', async () => {
        const response = await list(fixtures.staff, '?role=patient');
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.data.map((user) => user.username)).toEqual(['anong', 'mai']);
        response.body.data.forEach((user) => {
            expect(Object.keys(user).sort()).toEqual(['email', 'firstName', 'id', 'lastName', 'username']);
        });
        expect(JSON.stringify(response.body)).not.toMatch(/password|role|active|zed-off/);
    });

    it('dentists get the same list', async () => {
        const response = await list(fixtures.dentist, '?role=patient');
        expect(response.status).toBe(200);
        expect(response.body.data.map((user) => user.username)).toEqual(['anong', 'mai']);
        expect(Object.keys(response.body.data[0]).sort()).toEqual(['email', 'firstName', 'id', 'lastName', 'username']);
    });

    it('staff and dentists may still not list other roles (403)', async () => {
        for (const user of [fixtures.staff, fixtures.dentist]) {
            for (const role of ['admin', 'manager', 'staff']) {
                const response = await list(user, `?role=${role}`);
                expect(response.status).toBe(403);
                expect(response.body.code).toBe('DENTIST_LIST_ONLY');
            }
        }
    });

    it('a patient may not list users at all (403)', async () => {
        const response = await list(fixtures.patient, '?role=patient');
        expect(response.status).toBe(403);
        expect(response.body.success).toBe(false);
        expect(User.findAll).not.toHaveBeenCalled();
    });

    it('managers keep the full directory (inactive accounts and role/active fields included)', async () => {
        const response = await list(fixtures.manager, '?role=patient');
        expect(response.status).toBe(200);
        expect(response.body.data.map((user) => user.username)).toEqual(['anong', 'mai', 'zed-off']);
        expect(response.body.data[0]).toEqual(expect.objectContaining({ role: 'patient', active: true }));
    });
});
