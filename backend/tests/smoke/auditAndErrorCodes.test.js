const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'audit-error-codes-test-secret';
process.env.JWT_REFRESH_SECRET = 'audit-error-codes-test-refresh-secret';

const app = require('../../app');
const { AuditLog, Expense, RefreshToken, TokenBlacklist, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const buildUser = (overrides = {}) => User.build({
    id: crypto.randomUUID(),
    username: 'someone',
    email: 'someone@example.com',
    role: 'staff',
    active: true,
    ...overrides
});

const admin = buildUser({ username: 'admin', email: 'admin@example.com', role: 'admin' });
const manager = buildUser({ username: 'boss', email: 'boss@example.com', role: 'manager' });
const staff = buildUser({ username: 'desk', email: 'desk@example.com', role: 'staff' });

const bearerFor = (user) => `Bearer ${jwt.sign({ userId: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;

const stubUsers = (...targets) => {
    const byId = new Map([admin, manager, staff, ...targets].map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
};

/** Turns auditing on and captures the rows that would be written. */
const captureAudit = () => {
    process.env.AUDIT_LOG = 'on';
    return jest.spyOn(AuditLog, 'create').mockImplementation(async (row) => row);
};

// recordAudit is fire-and-forget; let its promise settle before asserting.
const flush = () => new Promise((resolve) => setImmediate(resolve));

afterEach(() => {
    delete process.env.AUDIT_LOG;
    jest.restoreAllMocks();
});

describe('error responses carry a machine-readable code', () => {
    it('unknown route -> ROUTE_NOT_FOUND', async () => {
        const response = await request(app).get('/api/does-not-exist');
        expect(response.status).toBe(404);
        expect(response.body).toEqual({ success: false, code: 'ROUTE_NOT_FOUND', message: 'Route not found' });
    });

    it('missing and malformed tokens -> AUTH_REQUIRED / TOKEN_INVALID', async () => {
        const missing = await request(app).get('/api/expenses');
        expect(missing.status).toBe(401);
        expect(missing.body.code).toBe('AUTH_REQUIRED');

        const invalid = await request(app).get('/api/expenses').set('Authorization', 'Bearer not-a-jwt');
        expect(invalid.status).toBe(401);
        expect(invalid.body).toEqual({ success: false, code: 'TOKEN_INVALID', message: 'Invalid token' });
    });

    it('database unreachable during authentication -> 503 DATABASE_UNAVAILABLE', async () => {
        jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
        jest.spyOn(User, 'findByPk').mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED'), { name: 'SequelizeConnectionRefusedError' }));

        const response = await request(app).get('/api/expenses').set('Authorization', bearerFor(admin));

        expect(response.status).toBe(503);
        expect(response.body).toEqual({ success: false, code: 'DATABASE_UNAVAILABLE', message: 'Service temporarily unavailable' });
    });

    it('database unreachable inside a controller -> 503 DATABASE_UNAVAILABLE without internal detail', async () => {
        stubUsers();
        jest.spyOn(Expense, 'findAll').mockRejectedValue(Object.assign(new Error('secret-host:3306'), { name: 'SequelizeHostNotFoundError' }));

        const response = await request(app).get('/api/expenses').set('Authorization', bearerFor(admin));

        expect(response.status).toBe(503);
        expect(response.body.code).toBe('DATABASE_UNAVAILABLE');
        expect(JSON.stringify(response.body)).not.toContain('secret-host');
    });

    it('malformed JSON -> MALFORMED_JSON', async () => {
        const response = await request(app)
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send('{"username": ');
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('MALFORMED_JSON');
    });

    it('login without credentials -> CREDENTIALS_REQUIRED with per-field codes', async () => {
        const response = await request(app).post('/api/auth/login').send({});
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            success: false,
            code: 'CREDENTIALS_REQUIRED',
            message: 'Username and password are required',
            details: [
                { field: 'username', message: 'Username is required', code: 'FIELD_REQUIRED' },
                { field: 'password', message: 'Password is required', code: 'FIELD_REQUIRED' }
            ]
        });
    });

    it('Joi validation -> VALIDATION_FAILED with field, rule type and limit', async () => {
        stubUsers();
        const response = await request(app)
            .post('/api/expenses')
            .set('Authorization', bearerFor(admin))
            .send({ expenseDate: '2026-02-30', category: 'nope', description: 'x', amount: 10, vendor: 'v'.repeat(300) });

        expect(response.status).toBe(400);
        expect(response.body.code).toBe('VALIDATION_FAILED');
        const byField = Object.fromEntries(response.body.details.map((detail) => [detail.field, detail]));
        expect(byField.expenseDate).toMatchObject({ code: 'FIELD_INVALID_DATE', type: 'date.only' });
        expect(byField.category).toMatchObject({ code: 'FIELD_INVALID_OPTION', type: 'any.only' });
        expect(byField.vendor).toMatchObject({ code: 'FIELD_TOO_LONG', type: 'string.max', limit: 255 });
    });

    it('wrong role -> ACCESS_DENIED; controller conflicts get their specific code', async () => {
        stubUsers();
        const denied = await request(app).get('/api/admin/audit-logs').set('Authorization', bearerFor(staff));
        expect(denied.status).toBe(403);
        expect(denied.body.code).toBe('ACCESS_DENIED');

        jest.spyOn(User, 'findOne').mockResolvedValue({ username: 'taken' });
        const taken = await request(app)
            .post('/api/admin/users')
            .set('Authorization', bearerFor(admin))
            .send({ username: 'taken', email: 'new@example.com', password: 'Passw0rdOK', role: 'staff' });
        expect(taken.status).toBe(409);
        expect(taken.body).toEqual({ success: false, code: 'USERNAME_TAKEN', message: 'Username already exists' });
    });
});

describe('audit trail', () => {
    const loginAs = async (user, password) => {
        jest.spyOn(User, 'scope').mockReturnValue({ findOne: async () => user });
        jest.spyOn(RefreshToken, 'storeToken').mockResolvedValue({});
        return request(app).post('/api/auth/login').set('User-Agent', 'audit-test').send({ username: user ? user.username : 'ghost', password });
    };

    it('records a successful login with the actor snapshot, IP and user agent, and never the password', async () => {
        const audit = captureAudit();
        const user = buildUser({ username: 'dent', role: 'dentist', password_hash: await User.hashPassword('Corr3ctHorse'), failedLoginAttempts: 0, lockUntil: null });

        const response = await loginAs(user, 'Corr3ctHorse');
        await flush();

        expect(response.status).toBe(200);
        expect(audit).toHaveBeenCalledTimes(1);
        const [row] = audit.mock.calls[0];
        expect(row).toMatchObject({
            action: 'LOGIN_SUCCESS', entityType: 'user', entityId: user.id,
            actorId: user.id, actorUsername: 'dent', actorRole: 'dentist', userAgent: 'audit-test'
        });
        expect(typeof row.ipAddress).toBe('string');
        expect(JSON.stringify(row)).not.toMatch(/Corr3ctHorse|\$2[aby]\$/);
    }, 30000);

    it('records failed logins with a reason; an unknown username is not stored', async () => {
        const audit = captureAudit();
        jest.spyOn(User, 'increment').mockResolvedValue();
        jest.spyOn(User, 'update').mockResolvedValue([0]);
        const user = buildUser({ username: 'dent', role: 'dentist', password_hash: await User.hashPassword('Corr3ctHorse'), failedLoginAttempts: 0 });

        const wrong = await loginAs(user, 'Wr0ngGuess');
        const unknown = await loginAs(null, 'Wr0ngGuess');
        await flush();

        expect(wrong.status).toBe(401);
        expect(unknown.status).toBe(401);
        expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
        const rows = audit.mock.calls.map(([row]) => row);
        expect(rows[0]).toMatchObject({ action: 'LOGIN_FAILURE', actorId: user.id, changes: { metadata: { reason: 'wrong_password' } } });
        expect(rows[1]).toMatchObject({ action: 'LOGIN_FAILURE', actorId: null, actorUsername: null, changes: { metadata: { reason: 'unknown_user' } } });
        expect(JSON.stringify(rows)).not.toMatch(/Wr0ngGuess|ghost/);
    }, 30000);

    it('records an admin creating a user without the password', async () => {
        stubUsers();
        const audit = captureAudit();
        jest.spyOn(User, 'findOne').mockResolvedValue(null);
        jest.spyOn(User, 'create').mockImplementation(async (values) => buildUser(values));

        const response = await request(app)
            .post('/api/admin/users')
            .set('Authorization', bearerFor(admin))
            .send({ username: 'newdesk', email: 'newdesk@example.com', password: 'Passw0rdOK', role: 'staff' });
        await flush();

        expect(response.status).toBe(201);
        const [row] = audit.mock.calls[0];
        expect(row).toMatchObject({ action: 'CREATE', entityType: 'user', actorUsername: 'admin', changes: { after: { username: 'newdesk', role: 'staff', active: true } } });
        expect(JSON.stringify(row)).not.toMatch(/Passw0rdOK|newdesk@example\.com/);
    });

    it('records an expense update with before/after values of the changed fields', async () => {
        stubUsers();
        const audit = captureAudit();
        const expense = Expense.build({ id: crypto.randomUUID(), expenseDate: '2026-12-01', category: 'supplies', description: 'Gloves', amount: '100.00' });
        jest.spyOn(Expense, 'findByPk').mockResolvedValue(expense);
        jest.spyOn(expense, 'update').mockImplementation(async (changes) => expense.set(changes));

        const response = await request(app)
            .patch(`/api/expenses/${expense.id}`)
            .set('Authorization', bearerFor(manager))
            .send({ amount: 250 });
        await flush();

        expect(response.status).toBe(200);
        const [row] = audit.mock.calls[0];
        expect(row).toMatchObject({
            action: 'UPDATE', entityType: 'expense', entityId: expense.id, actorRole: 'manager',
            changes: { fields: ['amount'], before: { amount: '100.00' }, after: { amount: '250.00' } }
        });
    });

    it('a failing audit write never breaks the request', async () => {
        stubUsers();
        process.env.AUDIT_LOG = 'on';
        jest.spyOn(AuditLog, 'create').mockRejectedValue(new Error('audit table missing'));
        const expense = Expense.build({ id: crypto.randomUUID(), expenseDate: '2026-12-01', category: 'supplies', description: 'Gloves', amount: '100.00' });
        jest.spyOn(Expense, 'findByPk').mockResolvedValue(expense);
        jest.spyOn(expense, 'destroy').mockResolvedValue();

        const response = await request(app).delete(`/api/expenses/${expense.id}`).set('Authorization', bearerFor(admin));
        await flush();

        expect(response.status).toBe(200);
    });
});

describe('GET /api/admin/audit-logs', () => {
    const row = (overrides = {}) => AuditLog.build({
        id: crypto.randomUUID(),
        created_at: new Date('2026-12-05T03:00:00Z'),
        actorId: admin.id,
        actorUsername: 'admin',
        actorRole: 'admin',
        action: 'UPDATE',
        entityType: 'service',
        entityId: 'svc-1',
        changes: JSON.stringify({ fields: ['basePrice'] }),
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
        ...overrides
    });

    it('is admin only (managers are refused)', async () => {
        stubUsers();
        const response = await request(app).get('/api/admin/audit-logs').set('Authorization', bearerFor(manager));
        expect(response.status).toBe(403);
        expect(response.body.code).toBe('ACCESS_DENIED');
    });

    it('lists newest first with pagination and turns filters into a query', async () => {
        stubUsers();
        const find = jest.spyOn(AuditLog, 'findAndCountAll').mockResolvedValue({ count: 51, rows: [row()] });

        const response = await request(app)
            .get('/api/admin/audit-logs')
            .query({ page: 2, limit: 25, from: '2026-12-01', to: '2026-12-05', actor: 'adm', action: 'UPDATE', entityType: 'service' })
            .set('Authorization', bearerFor(admin));

        expect(response.status).toBe(200);
        expect(response.body.pagination).toEqual({ total: 51, page: 2, limit: 25, totalPages: 3 });
        expect(response.body.data[0]).toMatchObject({
            actor: { id: admin.id, username: 'admin', role: 'admin' },
            action: 'UPDATE', entityType: 'service', entityId: 'svc-1', changes: { fields: ['basePrice'] }
        });
        const options = find.mock.calls[0][0];
        expect(options).toMatchObject({ limit: 25, offset: 25, order: [['created_at', 'DESC'], ['id', 'DESC']] });
        expect(options.where).toMatchObject({ action: 'UPDATE', entityType: 'service' });
        // Clinic-local days (Asia/Bangkok, UTC+7): 1 Dec 00:00 up to, not including, 6 Dec 00:00.
        const range = Object.getOwnPropertySymbols(options.where.created_at).map((symbol) => options.where.created_at[symbol]);
        expect(range.map((date) => date.toISOString())).toEqual(['2026-11-30T17:00:00.000Z', '2026-12-05T17:00:00.000Z']);
    });

    it('rejects unknown filters and reversed ranges with coded details', async () => {
        stubUsers();
        const badAction = await request(app).get('/api/admin/audit-logs?action=HACK').set('Authorization', bearerFor(admin));
        expect(badAction.status).toBe(400);
        expect(badAction.body.details[0]).toMatchObject({ field: 'action', code: 'FIELD_INVALID_OPTION' });

        const reversed = await request(app).get('/api/admin/audit-logs?from=2026-12-05&to=2026-12-01').set('Authorization', bearerFor(admin));
        expect(reversed.status).toBe(400);
        expect(reversed.body.details[0]).toMatchObject({ field: 'to', code: 'END_BEFORE_START' });
    });

    it('offers no way to change or delete entries', async () => {
        stubUsers();
        for (const method of ['post', 'patch', 'put', 'delete']) {
            const response = await request(app)[method]('/api/admin/audit-logs').set('Authorization', bearerFor(admin));
            expect(response.status).toBe(404);
        }
        await expect(row().destroy()).rejects.toThrow(/append-only/);
    });
});
