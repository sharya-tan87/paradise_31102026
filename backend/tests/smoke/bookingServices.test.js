const crypto = require('crypto');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const app = require('../../app');
const { Service, sequelize } = require('../../models');
const { validatePublicRequest, validateStaffRequest } = require('../../middleware/validateAppointmentRequest');
const { addDays, todayInClinic, dayOfWeek } = require('../../services/clinicCalendar');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

/** An open day at least a few days ahead (the clinic is closed on Mondays). */
const openDate = () => {
    let date = addDays(todayInClinic(), 3);
    while (dayOfWeek(date) === 1) date = addDays(date, 1);
    return date;
};

const validBody = (serviceType) => ({
    name: 'Somchai Jaidee',
    phone: '081-234-5678',
    email: 'somchai@example.com',
    preferredDate: openDate(),
    preferredTime: '10:00',
    serviceType
});

/** Runs the middleware; resolves with { status, body } when it responds, or { next: true, body: req.body }. */
const run = (middleware, body) => new Promise((resolve) => {
    const req = { body };
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(payload) { resolve({ status: this.statusCode, body: payload }); return this; }
    };
    middleware(req, res, () => resolve({ next: true, body: req.body }));
});

const activeService = (name) => jest.spyOn(Service, 'findOne').mockImplementation(async ({ where }) => {
    const wanted = String(where.name[Symbol.for('eq')] ?? where.name).toLowerCase();
    return wanted === name.toLowerCase() ? Service.build({ name }) : null;
});

describe('appointment request serviceType', () => {
    it.each([['public', validatePublicRequest], ['staff', validateStaffRequest]])(
        '%s form accepts an active service added by an admin and stores its exact name',
        async (_form, middleware) => {
            activeService('Root Canal Treatment');

            const result = await run(middleware, validBody('  root canal treatment '));

            expect(result.next).toBe(true);
            expect(result.body.serviceType).toBe('Root Canal Treatment');
        }
    );

    it('only looks up active services', async () => {
        const findOne = activeService('Teeth Whitening');

        await run(validatePublicRequest, validBody('Teeth Whitening'));

        expect(findOne.mock.calls[0][0].where.active).toBe(true);
    });

    it('rejects a service that is not active (deactivated, renamed or made up)', async () => {
        jest.spyOn(Service, 'findOne').mockResolvedValue(null);

        const result = await run(validatePublicRequest, validBody('Teeth Whitening'));

        expect(result.status).toBe(400);
        expect(result.body.details).toEqual([expect.objectContaining({ field: 'serviceType' })]);
    });

    it.each(['Orthodontics', 'Other', 'dental implants'])(
        'still accepts the fixed fallback type %s (old requests and the offline fallback list use them)',
        async (value) => {
            jest.spyOn(Service, 'findOne').mockResolvedValue(null);

            const result = await run(validatePublicRequest, validBody(value));

            expect(result.next).toBe(true);
            expect(['Orthodontics', 'Other', 'Dental Implants']).toContain(result.body.serviceType);
        }
    );

    it('rejects a name longer than the column without querying', async () => {
        const findOne = jest.spyOn(Service, 'findOne');

        const result = await run(validatePublicRequest, validBody('x'.repeat(101)));

        expect(result.status).toBe(400);
        expect(findOne).not.toHaveBeenCalled();
    });

    it('answers 503 (not 500 or a crash) when the service lookup fails', async () => {
        jest.spyOn(Service, 'findOne').mockRejectedValue(new Error('connection lost'));

        const result = await run(validatePublicRequest, validBody('General Checkup'));

        expect(result.status).toBe(503);
        expect(result.body.success).toBe(false);
    });
});

describe('GET /api/services/public', () => {
    const PUBLIC_KEYS = ['category', 'description', 'descriptionTh', 'duration', 'id', 'name', 'nameTh'];

    it('is public, lists active services only and exposes no prices or internal fields', async () => {
        const findAll = jest.spyOn(Service, 'findAll').mockImplementation(async ({ attributes }) => {
            const full = Service.build({
                id: crypto.randomUUID(),
                name: 'Teeth Whitening',
                nameTh: 'ฟอกสีฟัน',
                description: 'Brighter smile',
                descriptionTh: 'ฟันขาวขึ้น',
                category: 'cosmetic',
                basePrice: '3500.00',
                duration: 60,
                active: true,
                sortOrder: 3
            });
            const visible = Object.fromEntries(attributes.map((key) => [key, full.get(key)]));
            return [Service.build(visible, { isNewRecord: false, raw: true })];
        });

        const response = await request(app).get('/api/services/public');

        expect(response.status).toBe(200);
        expect(findAll.mock.calls[0][0].where).toEqual({ active: true });
        expect(Object.keys(response.body[0]).sort()).toEqual(PUBLIC_KEYS);
        expect(JSON.stringify(response.body)).not.toMatch(/3500|sortOrder|basePrice|active/);
    });

    it('is rate limited per client', async () => {
        jest.spyOn(Service, 'findAll').mockResolvedValue([]);

        const response = await request(app).get('/api/services/public');

        expect(response.status).toBe(200);
        expect(response.headers).toHaveProperty('ratelimit-policy');
    });
});
