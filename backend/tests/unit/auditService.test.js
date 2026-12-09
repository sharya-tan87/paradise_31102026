const crypto = require('crypto');

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const { AuditLog, sequelize } = require('../../models');
const { buildAuditEntry, recordAudit, recordUserUpdate } = require('../../services/auditService');
const logger = require('../../utils/logger');

afterAll(() => sequelize.close());

const req = {
    ip: '203.0.113.7',
    user: { userId: '7f1c2c1e-5b55-4a8f-9a59-0a6f6c4c1d11', username: 'admin', role: 'admin' },
    get: (header) => (header === 'user-agent' ? 'jest-agent' : undefined)
};

const SECRETS = ['Sup3rSecret!', '$2a$10$abcdefghijklmnopqrstuv', '0812345678', '1103700012345', 'eyJhbGciOiJIUzI1NiJ9.token', 'allergic to penicillin'];

describe('buildAuditEntry', () => {
    it('snapshots the actor and the request origin', () => {
        const entry = buildAuditEntry(req, { action: 'DELETE', entityType: 'expense', entityId: 42 });
        expect(entry).toMatchObject({
            actorId: req.user.userId,
            actorUsername: 'admin',
            actorRole: 'admin',
            action: 'DELETE',
            entityType: 'expense',
            entityId: '42',
            ipAddress: '203.0.113.7',
            userAgent: 'jest-agent'
        });
    });

    it('records changed fields with values only for allow-listed, non-sensitive fields', () => {
        const entry = buildAuditEntry(req, {
            action: 'UPDATE',
            entityType: 'expense',
            entityId: 'e1',
            before: { amount: '100.00', category: 'supplies', description: 'old text', updated_at: new Date(1) },
            after: { amount: '250.00', category: 'supplies', description: 'new text', updated_at: new Date(2) }
        });
        expect(entry.changes).toEqual({
            fields: ['amount', 'description'],
            before: { amount: '100.00' },
            after: { amount: '250.00' }
        });
    });

    it('never stores passwords, hashes, tokens, phone or ID numbers or clinical text', () => {
        const entry = buildAuditEntry(req, {
            action: 'UPDATE',
            entityType: 'patient',
            entityId: 'HN000001',
            before: { phone: '0899999999', nationalId: '0', notes: 'x', firstName: 'A' },
            after: {
                phone: SECRETS[2], nationalId: SECRETS[3], notes: SECRETS[5], firstName: 'B',
                password: SECRETS[0], password_hash: SECRETS[1], refreshToken: SECRETS[4]
            },
            metadata: { password: SECRETS[0], token: SECRETS[4], phone: SECRETS[2], reason: 'test' }
        });
        const stored = JSON.stringify(entry);
        SECRETS.forEach((secret) => expect(stored).not.toContain(secret));
        expect(entry.changes.fields).toEqual(expect.arrayContaining(['phone', 'nationalId', 'notes', 'firstName']));
        expect(entry.changes.before).toBeUndefined();
        expect(entry.changes.metadata).toEqual({ reason: 'test' });
    });

    it('does not store user passwords even when a caller passes them', () => {
        const entry = buildAuditEntry(req, {
            action: 'CREATE',
            entityType: 'user',
            entityId: 'u1',
            after: { username: 'newbie', role: 'staff', password: SECRETS[0], email: 'a@b.test' }
        });
        expect(entry.changes.after).toEqual({ username: 'newbie', role: 'staff' });
        expect(JSON.stringify(entry)).not.toContain(SECRETS[0]);
        expect(JSON.stringify(entry)).not.toContain('a@b.test');
    });

    it('accepts Sequelize instances and an explicit actor (login)', () => {
        const instance = { get: () => ({ name: 'Scaling', basePrice: '800.00' }) };
        const entry = buildAuditEntry(req, {
            action: 'LOGIN_SUCCESS', entityType: 'user', entityId: 'u2',
            actor: { id: 'u2', username: 'dent', role: 'dentist' }
        });
        expect(entry).toMatchObject({ actorId: 'u2', actorUsername: 'dent', actorRole: 'dentist', changes: null });
        expect(buildAuditEntry(req, { action: 'CREATE', entityType: 'service', after: instance }).changes.after)
            .toEqual({ name: 'Scaling', basePrice: '800.00' });
        expect(buildAuditEntry(req, { action: 'LOGIN_FAILURE', entityType: 'user', actor: null })).toMatchObject({
            actorId: null, actorUsername: null, actorRole: null
        });
    });

    it('rejects unknown actions and entity types', () => {
        expect(() => buildAuditEntry(req, { action: 'HACK', entityType: 'user' })).toThrow(TypeError);
        expect(() => buildAuditEntry(req, { action: 'CREATE', entityType: 'nope' })).toThrow(TypeError);
    });
});

describe('recordAudit', () => {
    const previous = process.env.AUDIT_LOG;
    afterEach(() => {
        process.env.AUDIT_LOG = previous;
    });

    it('does not write under Jest unless AUDIT_LOG=on', async () => {
        delete process.env.AUDIT_LOG;
        const create = jest.spyOn(AuditLog, 'create').mockResolvedValue({});
        await expect(recordAudit(req, { action: 'LOGOUT', entityType: 'user' })).resolves.toBeNull();
        expect(create).not.toHaveBeenCalled();
    });

    it('writes the built entry when enabled', async () => {
        process.env.AUDIT_LOG = 'on';
        const create = jest.spyOn(AuditLog, 'create').mockResolvedValue({ id: 'row' });
        await expect(recordAudit(req, { action: 'LOGOUT', entityType: 'user', entityId: 'u1' })).resolves.toEqual({ id: 'row' });
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ action: 'LOGOUT', entityId: 'u1', actorUsername: 'admin' }));
    });

    it('never rejects: database errors and bad events are logged and swallowed', async () => {
        process.env.AUDIT_LOG = 'on';
        jest.spyOn(AuditLog, 'create').mockRejectedValue(new Error('db down'));
        const logged = jest.spyOn(logger, 'error').mockImplementation(() => {});
        await expect(recordAudit(req, { action: 'LOGOUT', entityType: 'user' })).resolves.toBeNull();
        await expect(recordAudit(req, { action: 'NOPE', entityType: 'user' })).resolves.toBeNull();
        await expect(recordAudit(null, undefined)).resolves.toBeNull();
        expect(logged).toHaveBeenCalledTimes(3);
    });
});

describe('recordUserUpdate', () => {
    it('splits an admin edit into role, status, password and profile events', async () => {
        process.env.AUDIT_LOG = 'on';
        const create = jest.spyOn(AuditLog, 'create').mockResolvedValue({});
        await recordUserUpdate(req, {
            userId: 'u9',
            before: { role: 'staff', active: true, firstName: 'A', email: 'old@x.test' },
            after: { role: 'manager', active: false, firstName: 'B', email: 'old@x.test' },
            fields: ['role', 'active', 'password', 'firstName', 'email']
        });
        delete process.env.AUDIT_LOG;
        const rows = create.mock.calls.map(([row]) => row);
        expect(rows.map((row) => row.action)).toEqual(['ROLE_CHANGE', 'SUSPEND', 'PASSWORD_RESET', 'UPDATE']);
        expect(rows[0].changes).toEqual({ fields: ['role'], before: { role: 'staff' }, after: { role: 'manager' } });
        expect(rows[3].changes).toEqual({ fields: ['firstName'] });
    });
});
