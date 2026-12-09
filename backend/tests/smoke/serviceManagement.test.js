const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'service-management-test-secret';

const app = require('../../app');
const { DentistProfile, DentistService, Service, TokenBlacklist, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const buildUser = (role) => User.build({
    id: crypto.randomUUID(),
    username: role,
    email: `${role}@clinic.test`,
    role,
    active: true
});

const users = Object.fromEntries(['manager', 'staff', 'dentist'].map((role) => [role, buildUser(role)]));

const bearer = (role) => {
    const user = users[role];
    return `Bearer ${jwt.sign({ userId: user.id, username: user.username, role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
};

beforeEach(() => {
    const byId = new Map(Object.values(users).map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
});

const buildService = (overrides = {}) => Service.build({
    id: crypto.randomUUID(),
    name: 'QA-Scaling',
    category: 'preventive',
    basePrice: '800.00',
    duration: 30,
    active: true,
    sortOrder: 0,
    ...overrides
});

describe('POST /api/services (manager)', () => {
    it('stores the price exactly as sent, including a numeric string', async () => {
        jest.spyOn(Service, 'findOne').mockResolvedValue(null);
        const create = jest.spyOn(Service, 'create').mockImplementation(async (value) => buildService(value));

        const response = await request(app)
            .post('/api/services')
            .set('Authorization', bearer('manager'))
            .send({ name: '  QA-Polish  ', basePrice: '1500.50', duration: 45, category: 'cosmetic' });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({ name: 'QA-Polish', basePrice: 1500.5, duration: 45, category: 'cosmetic' });
    });

    it.each([10.999, '10.999', 0.001])('rejects the price %p instead of rounding it', async (basePrice) => {
        const create = jest.spyOn(Service, 'create');

        const response = await request(app)
            .post('/api/services')
            .set('Authorization', bearer('manager'))
            .send({ name: 'QA-Polish', basePrice });

        expect(response.status).toBe(400);
        expect(response.body.details).toEqual([
            expect.objectContaining({ field: 'basePrice', message: 'basePrice must have no more than 2 decimal places' })
        ]);
        expect(create).not.toHaveBeenCalled();
    });

    it.each([
        [{}, 'name'],
        [{ name: 'QA-x', basePrice: -1 }, 'basePrice'],
        [{ name: 'QA-x', basePrice: 100000000 }, 'basePrice'],
        [{ name: 'QA-x', duration: 4 }, 'duration'],
        [{ name: 'QA-x', category: 'unknown' }, 'category']
    ])('rejects %j', async (body, field) => {
        const create = jest.spyOn(Service, 'create');

        const response = await request(app).post('/api/services').set('Authorization', bearer('manager')).send(body);

        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toEqual([field]);
        expect(create).not.toHaveBeenCalled();
    });

    it('answers 409 SERVICE_NAME_TAKEN for a duplicate name', async () => {
        jest.spyOn(Service, 'findOne').mockResolvedValue({ id: crypto.randomUUID() });
        const create = jest.spyOn(Service, 'create');

        const response = await request(app)
            .post('/api/services')
            .set('Authorization', bearer('manager'))
            .send({ name: 'QA-Scaling' });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ success: false, code: 'SERVICE_NAME_TAKEN' });
        expect(create).not.toHaveBeenCalled();
    });

    it.each(['staff', 'dentist'])('is forbidden for %s, who may still read the list', async (role) => {
        const create = jest.spyOn(Service, 'create');
        jest.spyOn(Service, 'findAll').mockResolvedValue([]);

        const write = await request(app).post('/api/services').set('Authorization', bearer(role)).send({ name: 'QA-x' });
        const read = await request(app).get('/api/services').set('Authorization', bearer(role));

        expect(write.status).toBe(403);
        expect(create).not.toHaveBeenCalled();
        expect(read.status).toBe(200);
    });
});

describe('PUT /api/services/:id (manager)', () => {
    it('clears the price with null and rejects a sub-satang price', async () => {
        const service = buildService();
        jest.spyOn(Service, 'findByPk').mockResolvedValue(service);
        const update = jest.spyOn(service, 'update').mockImplementation(async (changes) => service.set(changes));

        const rejected = await request(app)
            .put(`/api/services/${service.id}`)
            .set('Authorization', bearer('manager'))
            .send({ basePrice: 799.999 });
        expect(rejected.status).toBe(400);
        expect(update).not.toHaveBeenCalled();

        const cleared = await request(app)
            .put(`/api/services/${service.id}`)
            .set('Authorization', bearer('manager'))
            .send({ basePrice: null });
        expect(cleared.status).toBe(200);
        expect(update).toHaveBeenCalledWith({ basePrice: null });
    });
});

describe('DELETE /api/services/:id (manager)', () => {
    it('refuses with 409 SERVICE_IN_USE while a dentist profile offers the service', async () => {
        const service = buildService();
        jest.spyOn(Service, 'findByPk').mockResolvedValue(service);
        jest.spyOn(DentistService, 'count').mockResolvedValue(2);
        const destroy = jest.spyOn(service, 'destroy');

        const response = await request(app).delete(`/api/services/${service.id}`).set('Authorization', bearer('manager'));

        expect(response.status).toBe(409);
        expect(response.body.code).toBe('SERVICE_IN_USE');
        expect(destroy).not.toHaveBeenCalled();
    });
});

describe('PUT /api/dentist-profiles/user/:userId (manager)', () => {
    it('rejects a consultation fee finer than one satang instead of rounding it', async () => {
        const findProfile = jest.spyOn(DentistProfile, 'findOne');

        const response = await request(app)
            .put(`/api/dentist-profiles/user/${users.dentist.id}`)
            .set('Authorization', bearer('manager'))
            .field('consultationFee', '500.555');

        expect(response.status).toBe(400);
        expect(response.body.details).toEqual([
            expect.objectContaining({ field: 'consultationFee', message: 'consultationFee must have no more than 2 decimal places' })
        ]);
        expect(findProfile).not.toHaveBeenCalled();
    });
});
