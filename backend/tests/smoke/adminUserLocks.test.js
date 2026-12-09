const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'admin-user-locks-test-secret';

const app = require('../../app');
const { TokenBlacklist, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

const buildUser = (overrides = {}) => User.build({
    id: crypto.randomUUID(),
    username: 'someone',
    email: 'someone@clinic.test',
    role: 'staff',
    active: true,
    ...overrides
});

const admin = buildUser({ username: 'admin', email: 'admin@clinic.test', role: 'admin' });
const manager = buildUser({ username: 'boss', email: 'boss@clinic.test', role: 'manager' });
const tokenFor = (user) => `Bearer ${jwt.sign({ userId: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;

const stubUsers = (...users) => {
    const byId = new Map(users.map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
};

const inMinutes = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

describe('GET /api/admin/users exposes the lock state', () => {
    it('reports lockedUntil for a locked account, null for an expired lock, and never the attempt counter', async () => {
        stubUsers(admin);
        const lockedUntil = inMinutes(20);
        const rows = [
            buildUser({ username: 'locked', lockUntil: lockedUntil, failedLoginAttempts: 0 }),
            buildUser({ username: 'stale', lockUntil: inMinutes(-5), failedLoginAttempts: 3 }),
            buildUser({ username: 'fine', lockUntil: null })
        ];
        const findAll = jest.fn().mockResolvedValue(rows);
        const scope = jest.spyOn(User, 'scope').mockReturnValue({ findAll });

        const response = await request(app).get('/api/admin/users').set('Authorization', tokenFor(admin));

        expect(response.status).toBe(200);
        expect(scope).toHaveBeenCalledWith('withCredentials');
        // Only lockUntil is loaded beyond the usual list columns: no password hash, no counter.
        const { attributes } = findAll.mock.calls[0][0];
        expect(attributes).toContain('lockUntil');
        expect(attributes).not.toContain('failedLoginAttempts');
        expect(attributes).not.toContain('password_hash');

        const byName = Object.fromEntries(response.body.map((user) => [user.username, user]));
        expect(new Date(byName.locked.lockedUntil).getTime()).toBe(lockedUntil.getTime());
        expect(byName.stale.lockedUntil).toBeNull();
        expect(byName.fine.lockedUntil).toBeNull();
        response.body.forEach((user) => {
            expect(user).not.toHaveProperty('lockUntil');
            expect(user).not.toHaveProperty('failedLoginAttempts');
            expect(user).not.toHaveProperty('password_hash');
        });
    });
});

describe('POST /api/admin/users/:id/unlock', () => {
    it('clears the failed-attempt counter and the lock (admin)', async () => {
        const target = buildUser();
        stubUsers(admin, target);
        jest.spyOn(User, 'scope').mockReturnValue({
            findByPk: jest.fn().mockResolvedValue({ id: target.id, lockUntil: inMinutes(10) })
        });
        const update = jest.spyOn(target, 'update').mockResolvedValue(target);

        const response = await request(app).post(`/api/admin/users/${target.id}/unlock`).set('Authorization', tokenFor(admin));

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ id: target.id, wasLocked: true });
        expect(update).toHaveBeenCalledWith({ failedLoginAttempts: 0, lockUntil: null });
    });

    it('is admin only: a manager gets 403 and nothing changes', async () => {
        const target = buildUser();
        stubUsers(manager, target);
        const update = jest.spyOn(target, 'update');

        const response = await request(app).post(`/api/admin/users/${target.id}/unlock`).set('Authorization', tokenFor(manager));

        expect(response.status).toBe(403);
        expect(update).not.toHaveBeenCalled();
    });

    it('requires authentication', async () => {
        const response = await request(app).post(`/api/admin/users/${crypto.randomUUID()}/unlock`);
        expect(response.status).toBe(401);
    });
});

describe('reactivating a suspended user clears a stale lock', () => {
    it('POST /activate clears the lock and the counter', async () => {
        const target = buildUser({ active: false });
        stubUsers(admin, target);
        const update = jest.spyOn(target, 'update').mockResolvedValue(target);

        const response = await request(app).post(`/api/admin/users/${target.id}/activate`).set('Authorization', tokenFor(admin));

        expect(response.status).toBe(200);
        expect(update).toHaveBeenCalledWith({ active: true, failedLoginAttempts: 0, lockUntil: null });
    });

    it('PATCH { active: true } on a suspended user clears the lock too', async () => {
        const target = buildUser({ active: false });
        stubUsers(admin, target);
        const update = jest.spyOn(target, 'update').mockImplementation(async (changes) => target.set(changes));
        jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback({}));

        const response = await request(app)
            .patch(`/api/admin/users/${target.id}`)
            .set('Authorization', tokenFor(admin))
            .send({ active: true });

        expect(response.status).toBe(200);
        expect(update.mock.calls[0][0]).toMatchObject({ active: true, failedLoginAttempts: 0, lockUntil: null });
    });
});

describe('lock state stays off public endpoints', () => {
    it('the failed-login response does not reveal attempts or the lock', async () => {
        const locked = {
            id: crypto.randomUUID(), username: 'locked', active: true, lockUntil: inMinutes(10), failedLoginAttempts: 0,
            password_hash: require('bcryptjs').hashSync('Another-pass1', 4)
        };
        jest.spyOn(User, 'scope').mockReturnValue({ findOne: jest.fn().mockResolvedValue(locked) });
        jest.spyOn(User, 'findOne').mockResolvedValue(locked);

        const response = await request(app).post('/api/auth/login').send({ username: 'locked', password: 'Wrong-pass1' });

        expect(response.status).toBe(401);
        const body = JSON.stringify(response.body);
        expect(body).not.toMatch(/lock|attempt/i);
    });
});
