const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'clinic-settings-test-secret';

const app = require('../../app');
const { AuditLog, ClinicSetting, Procedure, TokenBlacklist, Treatment, User, Patient, sequelize } = require('../../models');
const { DEFINITIONS, visibleSettings } = require('../../services/clinicSettingsService');

afterAll(() => sequelize.close());
afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.AUDIT_LOG;
});

const flush = () => new Promise((resolve) => setImmediate(resolve));
// Audit writes are off under Jest unless a test opts in; the row itself goes to a stub.
const auditRows = () => {
    process.env.AUDIT_LOG = 'on';
    return jest.spyOn(AuditLog, 'create').mockResolvedValue({});
};

const ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];
const users = Object.fromEntries(ROLES.map((role) => [role, {
    id: crypto.randomUUID(), username: role, email: `${role}@clinic.test`, role, active: true
}]));

const bearer = (role) => `Bearer ${jwt.sign({ userId: users[role].id, username: role, role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const stored = (rows) => jest.spyOn(ClinicSetting, 'findAll').mockResolvedValue(rows);

beforeEach(() => {
    const byId = new Map(Object.values(users).map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transaction));
});

describe('GET /api/settings', () => {
    it.each(ROLES)('lets %s read the settings; with nothing stored the default is Universal', async (role) => {
        stored([]);
        const response = await request(app).get('/api/settings').set('Authorization', bearer(role));
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ toothNumbering: 'universal' });
    });

    it('returns the stored value', async () => {
        stored([{ key: 'toothNumbering', value: '"fdi"' }]);
        const response = await request(app).get('/api/settings').set('Authorization', bearer('patient'));
        expect(response.body).toEqual({ toothNumbering: 'fdi' });
    });

    it.each(['not json', '"palmer"', '42', ''])('falls back to the default when the stored value is %p', async (value) => {
        stored([{ key: 'toothNumbering', value }]);
        const response = await request(app).get('/api/settings').set('Authorization', bearer('staff'));
        expect(response.body).toEqual({ toothNumbering: 'universal' });
    });

    it('reads only whitelisted keys', async () => {
        const findAll = stored([]);
        await request(app).get('/api/settings').set('Authorization', bearer('staff'));
        expect(findAll.mock.calls[0][0].where).toEqual({ key: Object.keys(DEFINITIONS) });
    });

    it('requires authentication', async () => {
        const findAll = stored([]);
        expect((await request(app).get('/api/settings')).status).toBe(401);
        expect(findAll).not.toHaveBeenCalled();
    });

    it('returns a non-public setting to managers and admins only', () => {
        // Every current setting is public; this pins the rule for the first one that is not.
        const settings = { toothNumbering: 'fdi', hidden: 'x' };
        const definitions = { ...DEFINITIONS, hidden: { public: false } };
        expect(visibleSettings(settings, 'patient', definitions)).toEqual({ toothNumbering: 'fdi' });
        expect(visibleSettings(settings, 'staff', definitions)).toEqual({ toothNumbering: 'fdi' });
        expect(visibleSettings(settings, 'manager', definitions)).toEqual(settings);
        expect(visibleSettings(settings, 'admin', definitions)).toEqual(settings);
    });
});

describe('PUT /api/settings', () => {
    it.each(['manager', 'admin'])('lets %s change the tooth numbering system and records it in the audit log', async (role) => {
        stored([]);
        const upsert = jest.spyOn(ClinicSetting, 'upsert').mockResolvedValue([{}, true]);
        const audit = auditRows();

        const response = await request(app).put('/api/settings').set('Authorization', bearer(role)).send({ toothNumbering: 'fdi' });
        await flush();

        expect(response.status).toBe(200);
        expect(response.body).toEqual({ toothNumbering: 'fdi' });
        expect(upsert).toHaveBeenCalledWith({ key: 'toothNumbering', value: '"fdi"', updatedBy: users[role].id }, { transaction });
        expect(audit).toHaveBeenCalledTimes(1);
        expect(audit.mock.calls[0][0]).toMatchObject({
            actorId: users[role].id,
            actorRole: role,
            action: 'UPDATE',
            entityType: 'clinic_setting',
            entityId: 'toothNumbering',
            // both values are kept, so the log shows what the clinic switched from and to
            changes: { fields: ['toothNumbering'], before: { toothNumbering: 'universal' }, after: { toothNumbering: 'fdi' } }
        });
    });

    it('writes nothing and audits nothing when the value is already set', async () => {
        stored([{ key: 'toothNumbering', value: '"fdi"' }]);
        const upsert = jest.spyOn(ClinicSetting, 'upsert');
        const audit = auditRows();

        const response = await request(app).put('/api/settings').set('Authorization', bearer('manager')).send({ toothNumbering: 'fdi' });
        await flush();

        expect(response.status).toBe(200);
        expect(response.body).toEqual({ toothNumbering: 'fdi' });
        expect(upsert).not.toHaveBeenCalled();
        expect(audit).not.toHaveBeenCalled();
    });

    it.each([
        [{ toothNumbering: 'palmer' }, 'toothNumbering'],
        [{ toothNumbering: 'FDI' }, 'toothNumbering'],
        [{ toothNumbering: '' }, 'toothNumbering'],
        [{ toothNumbering: null }, 'toothNumbering'],
        [{ toothNumbering: ['fdi'] }, 'toothNumbering'],
        [{ toothNumbering: 'fdi', jwtSecret: 'x' }, 'jwtSecret'],
        [{ unknownKey: 'x' }, 'unknownKey']
    ])('rejects %j', async (body, field) => {
        stored([]);
        const upsert = jest.spyOn(ClinicSetting, 'upsert');
        const response = await request(app).put('/api/settings').set('Authorization', bearer('admin')).send(body);
        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toContain(field);
        expect(upsert).not.toHaveBeenCalled();
    });

    it('rejects an empty body', async () => {
        const upsert = jest.spyOn(ClinicSetting, 'upsert');
        const response = await request(app).put('/api/settings').set('Authorization', bearer('admin')).send({});
        expect(response.status).toBe(400);
        expect(upsert).not.toHaveBeenCalled();
    });

    it.each(['staff', 'dentist', 'patient'])('answers 403 to %s and changes nothing', async (role) => {
        const upsert = jest.spyOn(ClinicSetting, 'upsert');
        const response = await request(app).put('/api/settings').set('Authorization', bearer(role)).send({ toothNumbering: 'fdi' });
        expect(response.status).toBe(403);
        expect(upsert).not.toHaveBeenCalled();
    });

    it('answers 401 without a token', async () => {
        expect((await request(app).put('/api/settings').send({ toothNumbering: 'fdi' })).status).toBe(401);
    });
});

describe('the treatments API stays Universal whatever the setting is', () => {
    it('rejects an FDI code even when the clinic displays FDI', async () => {
        stored([{ key: 'toothNumbering', value: '"fdi"' }]);
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ hn: 'HN-00001', active: true });
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([{ code: 'D0120', active: true }]);
        const create = jest.spyOn(Treatment, 'create');

        const response = await request(app).post('/api/treatments').set('Authorization', bearer('dentist'))
            .send({ patientHN: 'HN-00001', treatmentDate: '2026-12-01', procedureCodes: ['D0120'], toothNumbers: [36] });

        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toContain('toothNumbers.0');
        expect(create).not.toHaveBeenCalled();
    });
});
