const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'procedure-management-test-secret';

const app = require('../../app');
const { Invoice, Patient, Procedure, TokenBlacklist, Treatment, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

const ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];
const users = Object.fromEntries(ROLES.map((role) => [role, {
    id: crypto.randomUUID(), username: role, email: `${role}@clinic.test`, role, active: true
}]));

const bearer = (role) => `Bearer ${jwt.sign({ userId: users[role].id, username: role, role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
const transaction = { LOCK: { UPDATE: 'UPDATE' } };

const buildProcedure = (overrides = {}) => {
    const row = {
        id: crypto.randomUUID(), code: 'D1110', label: 'Prophylaxis (Adult)', labelTh: null, patientLabel: null,
        patientLabelTh: null, price: '800.00', active: true, sortOrder: 20, ...overrides
    };
    row.update = jest.fn(async (changes) => Object.assign(row, changes));
    row.toJSON = () => ({ ...row });
    return row;
};

beforeEach(() => {
    const byId = new Map(Object.values(users).map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transaction));
});

describe('GET /api/procedures', () => {
    it.each(['admin', 'manager', 'dentist', 'staff'])('lets %s read the list, inactive ones included', async (role) => {
        const findAll = jest.spyOn(Procedure, 'findAll').mockResolvedValue([buildProcedure(), buildProcedure({ code: 'D2150', active: false })]);

        const response = await request(app).get('/api/procedures').set('Authorization', bearer(role));

        expect(response.status).toBe(200);
        expect(response.body.map((row) => row.code)).toEqual(['D1110', 'D2150']);
        expect(findAll.mock.calls[0][0].where).toEqual({});
    });

    it('filters by ?active=true', async () => {
        const findAll = jest.spyOn(Procedure, 'findAll').mockResolvedValue([]);
        await request(app).get('/api/procedures?active=true').set('Authorization', bearer('staff'));
        expect(findAll.mock.calls[0][0].where).toEqual({ active: true });
    });

    it('requires authentication (401) and refuses patients (403)', async () => {
        const findAll = jest.spyOn(Procedure, 'findAll');
        expect((await request(app).get('/api/procedures')).status).toBe(401);
        expect((await request(app).get('/api/procedures').set('Authorization', bearer('patient'))).status).toBe(403);
        expect(findAll).not.toHaveBeenCalled();
    });
});

describe('writes are limited to managers and admins', () => {
    const id = crypto.randomUUID();
    const calls = [
        ['post', '/api/procedures', { code: 'D9999', label: 'X', price: 1 }],
        ['put', `/api/procedures/${id}`, { price: 1 }],
        ['put', '/api/procedures/order', { ids: [id] }],
        ['patch', `/api/procedures/${id}/toggle`, {}]
    ];

    it.each(['staff', 'dentist', 'patient'])('answers 403 to %s and changes nothing', async (role) => {
        const create = jest.spyOn(Procedure, 'create');
        for (const [method, url, body] of calls) {
            const response = await request(app)[method](url).set('Authorization', bearer(role)).send(body);
            expect(response.status).toBe(403);
        }
        expect(create).not.toHaveBeenCalled();
    });

    it('answers 401 without a token', async () => {
        for (const [method, url, body] of calls) {
            expect((await request(app)[method](url).send(body)).status).toBe(401);
        }
    });

    it('has no delete route: procedures are only deactivated', async () => {
        const response = await request(app).delete(`/api/procedures/${id}`).set('Authorization', bearer('admin'));
        expect(response.status).toBe(404);
    });
});

describe('POST /api/procedures', () => {
    it.each(['manager', 'admin'])('lets %s create one, normalising the code and appending it to the list', async (role) => {
        jest.spyOn(Procedure, 'findOne').mockResolvedValue(null);
        jest.spyOn(Procedure, 'max').mockResolvedValue(150);
        const create = jest.spyOn(Procedure, 'create').mockImplementation(async (value) => buildProcedure(value));

        const response = await request(app).post('/api/procedures').set('Authorization', bearer(role))
            .send({ code: ' d9001 ', label: '  Whitening  ', labelTh: '', price: '1500.50' });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({ code: 'D9001', label: 'Whitening', labelTh: null, price: 1500.5, sortOrder: 160 });
    });

    it.each([
        [{ label: 'X', price: 1 }, 'code'],
        [{ code: 'D1', price: 1 }, 'label'],
        [{ code: 'D1', label: 'X' }, 'price'],
        [{ code: 'bad code!', label: 'X', price: 1 }, 'code'],
        [{ code: 'D1', label: 'X', price: -1 }, 'price'],
        [{ code: 'D1', label: 'X', price: 10.999 }, 'price'],
        [{ code: 'D1', label: 'X'.repeat(151), price: 1 }, 'label']
    ])('rejects %j on %s', async (body, field) => {
        const create = jest.spyOn(Procedure, 'create');
        const response = await request(app).post('/api/procedures').set('Authorization', bearer('manager')).send(body);
        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toContain(field);
        expect(create).not.toHaveBeenCalled();
    });

    it('answers 409 PROCEDURE_CODE_TAKEN for a duplicate code', async () => {
        jest.spyOn(Procedure, 'findOne').mockResolvedValue({ id: crypto.randomUUID() });
        const create = jest.spyOn(Procedure, 'create');
        const response = await request(app).post('/api/procedures').set('Authorization', bearer('manager'))
            .send({ code: 'D1110', label: 'X', price: 1 });
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PROCEDURE_CODE_TAKEN');
        expect(create).not.toHaveBeenCalled();
    });
});

describe('PUT /api/procedures/:id', () => {
    it('updates names and price', async () => {
        const row = buildProcedure();
        jest.spyOn(Procedure, 'findByPk').mockResolvedValue(row);

        const response = await request(app).put(`/api/procedures/${row.id}`).set('Authorization', bearer('manager'))
            .send({ label: 'Prophylaxis', price: 900, patientLabelTh: ' ขูดหินปูน ' });

        expect(response.status).toBe(200);
        expect(row.update).toHaveBeenCalledWith({ label: 'Prophylaxis', price: 900, patientLabelTh: 'ขูดหินปูน' });
    });

    it('answers 404 PROCEDURE_NOT_FOUND and 400 for an empty body', async () => {
        jest.spyOn(Procedure, 'findByPk').mockResolvedValue(null);
        const missing = await request(app).put(`/api/procedures/${crypto.randomUUID()}`).set('Authorization', bearer('manager')).send({ price: 1 });
        expect(missing.status).toBe(404);
        expect(missing.body.code).toBe('PROCEDURE_NOT_FOUND');

        const empty = await request(app).put(`/api/procedures/${crypto.randomUUID()}`).set('Authorization', bearer('manager')).send({});
        expect(empty.status).toBe(400);
    });

    it('refuses to change a code that treatments carry (409 PROCEDURE_CODE_IN_USE)', async () => {
        const row = buildProcedure();
        jest.spyOn(Procedure, 'findByPk').mockResolvedValue(row);
        jest.spyOn(Procedure, 'findOne').mockResolvedValue(null);
        jest.spyOn(Treatment, 'count').mockResolvedValue(3);

        const response = await request(app).put(`/api/procedures/${row.id}`).set('Authorization', bearer('manager')).send({ code: 'D1111' });

        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PROCEDURE_CODE_IN_USE');
        expect(row.update).not.toHaveBeenCalled();
    });

    it('changes the code of a procedure no treatment uses', async () => {
        const row = buildProcedure();
        jest.spyOn(Procedure, 'findByPk').mockResolvedValue(row);
        jest.spyOn(Procedure, 'findOne').mockResolvedValue(null);
        jest.spyOn(Treatment, 'count').mockResolvedValue(0);

        const response = await request(app).put(`/api/procedures/${row.id}`).set('Authorization', bearer('manager')).send({ code: 'd1111' });

        expect(response.status).toBe(200);
        expect(row.update).toHaveBeenCalledWith({ code: 'D1111' });
    });
});

describe('PATCH /api/procedures/:id/toggle (deactivate, never delete)', () => {
    it('flips active both ways and never destroys the row', async () => {
        const row = buildProcedure();
        row.destroy = jest.fn();
        jest.spyOn(Procedure, 'findByPk').mockResolvedValue(row);
        const destroy = jest.spyOn(Procedure, 'destroy');

        const off = await request(app).patch(`/api/procedures/${row.id}/toggle`).set('Authorization', bearer('manager'));
        expect(off.status).toBe(200);
        expect(off.body.active).toBe(false);
        const on = await request(app).patch(`/api/procedures/${row.id}/toggle`).set('Authorization', bearer('manager'));
        expect(on.body.active).toBe(true);

        expect(row.destroy).not.toHaveBeenCalled();
        expect(destroy).not.toHaveBeenCalled();
    });
});

describe('PUT /api/procedures/order', () => {
    it('numbers the listed procedures in order and puts unlisted ones after them', async () => {
        const [a, b, c] = ['D1', 'D2', 'D3'].map((code, index) => buildProcedure({ code, sortOrder: (index + 1) * 10 }));
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([a, b, c]);

        const response = await request(app).put('/api/procedures/order').set('Authorization', bearer('manager')).send({ ids: [c.id, a.id] });

        expect(response.status).toBe(200);
        expect(response.body.map((row) => row.code)).toEqual(['D3', 'D1', 'D2']);
        expect([c.sortOrder, a.sortOrder, b.sortOrder]).toEqual([10, 20, 30]);
    });

    it('rejects an unknown id (404) and duplicate ids (400)', async () => {
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([buildProcedure()]);
        const unknown = await request(app).put('/api/procedures/order').set('Authorization', bearer('manager')).send({ ids: [crypto.randomUUID()] });
        expect(unknown.status).toBe(404);
        const id = crypto.randomUUID();
        const duplicate = await request(app).put('/api/procedures/order').set('Authorization', bearer('manager')).send({ ids: [id, id] });
        expect(duplicate.status).toBe(400);
    });
});

describe('treatments use the procedures table', () => {
    const dentist = users.dentist;
    const body = (overrides) => ({
        patientHN: 'HN-09999', treatmentDate: '2999-01-01', status: 'planned', procedureCodes: ['D0120', 'D1110'], performedBy: dentist.id, ...overrides
    });
    const stubTreatmentCreate = (rows) => {
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ hn: 'HN-09999' });
        jest.spyOn(Procedure, 'findAll').mockResolvedValue(rows);
        return jest.spyOn(Treatment, 'create').mockImplementation(async (values) => ({ id: 't1', ...values }));
    };

    it('defaults the estimated cost to the sum of the DATABASE prices', async () => {
        const create = stubTreatmentCreate([
            buildProcedure({ code: 'D0120', price: '650.50' }), buildProcedure({ code: 'D1110', price: '900.00' })
        ]);

        const response = await request(app).post('/api/treatments').set('Authorization', bearer('manager')).send(body());

        expect(response.status).toBe(201);
        expect(create.mock.calls[0][0].estimatedCost).toBe(1550.5);
    });

    it('keeps an estimatedCost the user typed', async () => {
        const create = stubTreatmentCreate([buildProcedure({ code: 'D0120', price: '650.50' }), buildProcedure({ code: 'D1110' })]);
        await request(app).post('/api/treatments').set('Authorization', bearer('manager')).send(body({ estimatedCost: 100 }));
        expect(create.mock.calls[0][0].estimatedCost).toBe(100);
    });

    it('rejects an unknown or deactivated code (400) and creates nothing', async () => {
        const create = stubTreatmentCreate([buildProcedure({ code: 'D0120' }), buildProcedure({ code: 'D1110', active: false })]);

        const response = await request(app).post('/api/treatments').set('Authorization', bearer('manager'))
            .send(body({ procedureCodes: ['D0120', 'D1110', 'D0000'] }));

        expect(response.status).toBe(400);
        expect(response.body.details[0]).toMatchObject({ field: 'procedureCodes' });
        expect(response.body.details[0].message).toContain('D1110, D0000');
        expect(create).not.toHaveBeenCalled();
    });

    it('normalises code case before looking it up', async () => {
        const create = stubTreatmentCreate([buildProcedure({ code: 'D0120', price: '500.00' })]);
        const response = await request(app).post('/api/treatments').set('Authorization', bearer('manager')).send(body({ procedureCodes: ['d0120'] }));
        expect(response.status).toBe(201);
        expect(create.mock.calls[0][0].procedureCodes).toEqual(['D0120']);
    });

    it('lets an edit keep a code that was deactivated after the record was made, but not add one', async () => {
        const treatment = {
            id: crypto.randomUUID(), patientHN: 'HN-09999', procedureCodes: ['D2150'], performedBy: users.manager.id,
            treatmentDate: '2020-01-01', status: 'completed', estimatedCost: '0.00', invoiceId: null
        };
        treatment.update = jest.fn(async (changes) => Object.assign(treatment, changes));
        jest.spyOn(Treatment, 'findByPk').mockResolvedValue(treatment);
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([
            buildProcedure({ code: 'D2150', active: false }), buildProcedure({ code: 'D0120' })
        ]);

        const kept = await request(app).patch(`/api/treatments/${treatment.id}`).set('Authorization', bearer('manager'))
            .send({ procedureCodes: ['D2150', 'D0120'] });
        expect(kept.status).toBe(200);

        treatment.procedureCodes = ['D0120'];
        const added = await request(app).patch(`/api/treatments/${treatment.id}`).set('Authorization', bearer('manager'))
            .send({ procedureCodes: ['D0120', 'D2150'] });
        expect(added.status).toBe(400);
    });
});

describe('POST /api/invoices line-item descriptions', () => {
    const invoiceTreatments = [
        { id: crypto.randomUUID(), patientHN: 'HN-09999', procedureCodes: ['D0120', 'D1110', 'X-GONE'], description: null, estimatedCost: '1300.00', treatmentDate: '2026-12-01', status: 'completed', invoiceId: null },
        { id: crypto.randomUUID(), patientHN: 'HN-09999', procedureCodes: ['D0120'], description: 'Written by the dentist', estimatedCost: '500.00', treatmentDate: '2026-12-02', status: 'completed', invoiceId: null }
    ];

    it('names the procedures instead of listing raw codes when a treatment has no description', async () => {
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ hn: 'HN-09999' });
        jest.spyOn(Treatment, 'findAll').mockResolvedValue(invoiceTreatments);
        jest.spyOn(Treatment, 'update').mockResolvedValue([2]);
        jest.spyOn(Invoice, 'generateInvoiceNumber').mockResolvedValue('INV-2026-00001');
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([
            buildProcedure({ code: 'D0120', label: 'Periodic Oral Evaluation' }),
            buildProcedure({ code: 'D1110', label: 'Prophylaxis (Adult)', active: false })
        ]);
        const create = jest.spyOn(Invoice, 'create').mockImplementation(async (values) => ({ id: 'i1', ...values }));

        const response = await request(app).post('/api/invoices').set('Authorization', bearer('manager'))
            .send({ patientHN: 'HN-09999', treatmentIds: invoiceTreatments.map((treatment) => treatment.id) });

        expect(response.status).toBe(201);
        const descriptions = create.mock.calls[0][0].lineItems.map((item) => item.description);
        // A code with no procedure row falls back to the code; the dentist's own description wins.
        expect(descriptions).toEqual(['Periodic Oral Evaluation, Prophylaxis (Adult), X-GONE', 'Written by the dentist']);
    });
});
