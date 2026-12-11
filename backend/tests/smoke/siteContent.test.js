const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'site-content-test-secret';

const app = require('../../app');
const { Promotion, Testimonial, TokenBlacklist, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

const ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];
const users = Object.fromEntries(ROLES.map((role) => [role, {
    id: crypto.randomUUID(), username: role, email: `${role}@clinic.test`, role, active: true
}]));

const bearer = (role) => `Bearer ${jwt.sign({ userId: users[role].id, username: role, role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
const transaction = { LOCK: { UPDATE: 'UPDATE' } };

const asRow = (values) => {
    const row = { id: crypto.randomUUID(), ...values };
    row.update = jest.fn(async (changes) => Object.assign(row, changes));
    row.destroy = jest.fn(async () => {});
    row.toJSON = () => {
        const { update, destroy, toJSON, ...plain } = row;
        return plain;
    };
    return row;
};

const buildPromotion = (overrides = {}) => asRow({
    icon: 'star', featured: false, badgeTh: 'แพ็กเกจ', badgeEn: null, titleTh: 'จัดฟัน', titleEn: 'Braces',
    itemsTh: 'ติดเครื่องมือ\nเอกซเรย์', itemsEn: null, priceLabelTh: 'เริ่มต้น', priceLabelEn: null, priceAmount: '15990.00',
    highlightTh: null, highlightEn: null, finePrintTh: null, finePrintEn: null,
    published: true, sortOrder: 10, created_at: new Date(), updated_at: new Date(), ...overrides
});

const buildTestimonial = (overrides = {}) => asRow({
    authorNameTh: 'คุณสมหญิง', authorNameEn: null, serviceTh: 'จัดฟันแบบใส', serviceEn: null,
    quoteTh: 'หมอมือเบามาก', quoteEn: null, rating: 5,
    published: true, sortOrder: 10, created_at: new Date(), updated_at: new Date(), ...overrides
});

beforeEach(() => {
    const byId = new Map(Object.values(users).map((user) => [user.id, user]));
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => byId.get(id) || null);
    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transaction));
});

const RESOURCES = [
    ['promotions', Promotion, buildPromotion, { titleTh: 'ฟอกสีฟัน' }, 'PROMOTION_NOT_FOUND'],
    ['testimonials', Testimonial, buildTestimonial, { authorNameTh: 'คุณวิทยา', quoteTh: 'บริการดี' }, 'TESTIMONIAL_NOT_FOUND']
];

describe('GET /api/site-content/public', () => {
    it('answers without authentication, asks only for published rows and allows a short cache', async () => {
        const promotions = jest.spyOn(Promotion, 'findAll').mockResolvedValue([buildPromotion()]);
        const testimonials = jest.spyOn(Testimonial, 'findAll').mockResolvedValue([buildTestimonial()]);

        const response = await request(app).get('/api/site-content/public');

        expect(response.status).toBe(200);
        expect(promotions.mock.calls[0][0].where).toEqual({ published: true });
        expect(testimonials.mock.calls[0][0].where).toEqual({ published: true });
        expect(response.headers['cache-control']).toBe('public, max-age=60');
        expect(Object.keys(response.body).sort()).toEqual(['promotions', 'testimonials']);
    });

    it('never returns an unpublished row, even if the query were to hand one back', async () => {
        jest.spyOn(Promotion, 'findAll').mockResolvedValue([buildPromotion(), buildPromotion({ titleTh: 'ร่าง', published: false })]);
        jest.spyOn(Testimonial, 'findAll').mockResolvedValue([buildTestimonial({ published: false }), buildTestimonial({ authorNameTh: 'คุณวิทยา' })]);

        const response = await request(app).get('/api/site-content/public');

        expect(response.body.promotions.map((row) => row.titleTh)).toEqual(['จัดฟัน']);
        expect(response.body.testimonials.map((row) => row.authorNameTh)).toEqual(['คุณวิทยา']);
    });

    it('returns only display fields: no bookkeeping columns, the price as a number', async () => {
        jest.spyOn(Promotion, 'findAll').mockResolvedValue([buildPromotion(), buildPromotion({ priceAmount: null })]);
        jest.spyOn(Testimonial, 'findAll').mockResolvedValue([buildTestimonial()]);

        const { body } = await request(app).get('/api/site-content/public');

        [...body.promotions, ...body.testimonials].forEach((row) => {
            ['published', 'sortOrder', 'created_at', 'updated_at'].forEach((name) => expect(row).not.toHaveProperty(name));
        });
        expect(body.promotions.map((row) => row.priceAmount)).toEqual([15990, null]);
        expect(body.promotions[0]).toMatchObject({ icon: 'star', titleTh: 'จัดฟัน', titleEn: 'Braces', itemsTh: 'ติดเครื่องมือ\nเอกซเรย์' });
        expect(body.testimonials[0]).toMatchObject({ authorNameTh: 'คุณสมหญิง', quoteTh: 'หมอมือเบามาก', rating: 5 });
    });

    it('is read-only: no unauthenticated write reaches a model', async () => {
        const create = jest.spyOn(Promotion, 'create');
        expect((await request(app).post('/api/site-content/public').send({ titleTh: 'x' })).status).toBe(404);
        expect((await request(app).post('/api/site-content/promotions').send({ titleTh: 'x' })).status).toBe(401);
        expect(create).not.toHaveBeenCalled();
    });

    it('answers 500 LOAD_FAILED without internal detail when the query fails', async () => {
        jest.spyOn(Promotion, 'findAll').mockRejectedValue(new Error('SELECT exploded at 10.0.0.5'));
        jest.spyOn(Testimonial, 'findAll').mockResolvedValue([]);
        const response = await request(app).get('/api/site-content/public');
        expect(response.status).toBe(500);
        expect(response.body.code).toBe('LOAD_FAILED');
        expect(JSON.stringify(response.body)).not.toContain('10.0.0.5');
    });
});

describe.each(RESOURCES)('/api/site-content/%s', (name, model, build, minimal, notFoundCode) => {
    const base = `/api/site-content/${name}`;
    const id = crypto.randomUUID();
    const calls = [
        ['get', base, undefined],
        ['post', base, minimal],
        ['put', `${base}/${id}`, { published: true }],
        ['put', `${base}/order`, { ids: [id] }],
        ['patch', `${base}/${id}/toggle`, {}],
        ['delete', `${base}/${id}`, undefined]
    ];

    it.each(['staff', 'dentist', 'patient'])('answers 403 to %s on every route and touches nothing', async (role) => {
        const spies = ['findAll', 'findByPk', 'create'].map((method) => jest.spyOn(model, method));
        for (const [method, url, body] of calls) {
            const response = await request(app)[method](url).set('Authorization', bearer(role)).send(body);
            expect(response.status).toBe(403);
        }
        spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    });

    it('answers 401 without a token on every route', async () => {
        for (const [method, url, body] of calls) {
            expect((await request(app)[method](url).send(body)).status).toBe(401);
        }
    });

    it.each(['manager', 'admin'])('lets %s list every entry, unpublished ones included', async (role) => {
        const findAll = jest.spyOn(model, 'findAll').mockResolvedValue([build(), build({ published: false })]);

        const response = await request(app).get(base).set('Authorization', bearer(role));

        expect(response.status).toBe(200);
        expect(response.body.map((row) => row.published)).toEqual([true, false]);
        expect(findAll.mock.calls[0][0].where).toBeUndefined();
    });

    it.each(['manager', 'admin'])('lets %s create one: unpublished unless asked, appended to the list', async (role) => {
        jest.spyOn(model, 'max').mockResolvedValue(30);
        const create = jest.spyOn(model, 'create').mockImplementation(async (value) => build({ published: false, ...value }));

        const response = await request(app).post(base).set('Authorization', bearer(role)).send(minimal);

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({ ...minimal, sortOrder: 40 });
        expect(response.body.published).toBe(false);
    });

    it('answers 404 with its own code for an unknown or malformed id', async () => {
        jest.spyOn(model, 'findByPk').mockResolvedValue(null);
        for (const target of [crypto.randomUUID(), 'not-a-uuid']) {
            const response = await request(app).put(`${base}/${target}`).set('Authorization', bearer('manager')).send({ published: true });
            expect(response.status).toBe(404);
            expect(response.body.code).toBe(notFoundCode);
        }
    });

    it('rejects an empty update and unknown fields (400)', async () => {
        const findByPk = jest.spyOn(model, 'findByPk');
        const empty = await request(app).put(`${base}/${id}`).set('Authorization', bearer('manager')).send({});
        expect(empty.status).toBe(400);
        const unknown = await request(app).put(`${base}/${id}`).set('Authorization', bearer('manager')).send({ html: '<b>x</b>' });
        expect(unknown.status).toBe(400);
        expect(findByPk).not.toHaveBeenCalled();
    });

    it('publishes and unpublishes with PATCH /:id/toggle', async () => {
        const row = build({ published: false });
        jest.spyOn(model, 'findByPk').mockResolvedValue(row);

        const on = await request(app).patch(`${base}/${row.id}/toggle`).set('Authorization', bearer('manager'));
        expect(on.status).toBe(200);
        expect(on.body.published).toBe(true);
        const off = await request(app).patch(`${base}/${row.id}/toggle`).set('Authorization', bearer('admin'));
        expect(off.body.published).toBe(false);
        expect(row.destroy).not.toHaveBeenCalled();
    });

    it('numbers the listed entries in order and puts unlisted ones after them', async () => {
        const [a, b, c] = [10, 20, 30].map((sortOrder) => build({ sortOrder }));
        jest.spyOn(model, 'findAll').mockResolvedValue([a, b, c]);

        const response = await request(app).put(`${base}/order`).set('Authorization', bearer('manager')).send({ ids: [c.id, a.id] });

        expect(response.status).toBe(200);
        expect(response.body.map((row) => row.id)).toEqual([c.id, a.id, b.id]);
        expect([c.sortOrder, a.sortOrder, b.sortOrder]).toEqual([10, 20, 30]);
    });

    it('rejects an unknown id (404) and duplicate ids (400) when reordering', async () => {
        jest.spyOn(model, 'findAll').mockResolvedValue([build()]);
        const unknown = await request(app).put(`${base}/order`).set('Authorization', bearer('manager')).send({ ids: [crypto.randomUUID()] });
        expect(unknown.status).toBe(404);
        const duplicate = await request(app).put(`${base}/order`).set('Authorization', bearer('manager')).send({ ids: [id, id] });
        expect(duplicate.status).toBe(400);
    });

    it('deletes an entry', async () => {
        const row = build();
        jest.spyOn(model, 'findByPk').mockResolvedValue(row);

        const response = await request(app).delete(`${base}/${row.id}`).set('Authorization', bearer('manager'));

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(row.destroy).toHaveBeenCalledTimes(1);
    });
});

describe('promotion validation', () => {
    const post = (body) => request(app).post('/api/site-content/promotions').set('Authorization', bearer('manager')).send(body);

    it('trims text, stores empty optional text as NULL and tidies the item lines', async () => {
        jest.spyOn(Promotion, 'max').mockResolvedValue(null);
        const create = jest.spyOn(Promotion, 'create').mockImplementation(async (value) => buildPromotion(value));

        const response = await post({
            titleTh: '  จัดฟัน  ', titleEn: '', badgeTh: ' แพ็กเกจ ', itemsTh: ' ติดเครื่องมือ \r\n\r\n เอกซเรย์ ',
            priceAmount: '15990.50', icon: 'star', featured: true, published: true
        });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({
            titleTh: 'จัดฟัน', titleEn: null, badgeTh: 'แพ็กเกจ', itemsTh: 'ติดเครื่องมือ\nเอกซเรย์',
            priceAmount: 15990.5, icon: 'star', featured: true, published: true, sortOrder: 10
        });
    });

    it('stores markup as the literal text that was typed (the website renders text only)', async () => {
        jest.spyOn(Promotion, 'max').mockResolvedValue(0);
        const create = jest.spyOn(Promotion, 'create').mockImplementation(async (value) => buildPromotion(value));
        const response = await post({ titleTh: '<script>alert(1)</script>' });
        expect(response.status).toBe(201);
        expect(create.mock.calls[0][0].titleTh).toBe('<script>alert(1)</script>');
    });

    it.each([
        [{}, 'titleTh'],
        [{ titleTh: '   ' }, 'titleTh'],
        [{ titleTh: 'ก'.repeat(121) }, 'titleTh'],
        [{ titleTh: 'x', titleEn: 'x'.repeat(121) }, 'titleEn'],
        [{ titleTh: 'x', badgeTh: 'x'.repeat(61) }, 'badgeTh'],
        [{ titleTh: 'x', highlightTh: 'x'.repeat(81) }, 'highlightTh'],
        [{ titleTh: 'x', finePrintEn: 'x'.repeat(201) }, 'finePrintEn'],
        [{ titleTh: 'x', itemsTh: 'x'.repeat(601) }, 'itemsTh'],
        [{ titleTh: 'x', itemsTh: Array.from({ length: 9 }, (_, index) => `item ${index}`).join('\n') }, 'itemsTh'],
        [{ titleTh: 'two\nlines' }, 'titleTh'],
        [{ titleTh: 'x', priceAmount: -1 }, 'priceAmount'],
        [{ titleTh: 'x', priceAmount: 10.999 }, 'priceAmount'],
        [{ titleTh: 'x', priceAmount: 'cheap' }, 'priceAmount'],
        [{ titleTh: 'x', icon: 'skull' }, 'icon'],
        [{ titleTh: 'x', published: 'maybe' }, 'published'],
        [{ titleTh: 'x', sortOrder: -5 }, 'sortOrder'],
        [{ titleTh: 'x', id: crypto.randomUUID() }, 'id']
    ])('rejects %j on %s', async (body, field) => {
        const create = jest.spyOn(Promotion, 'create');
        const response = await post(body);
        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toContain(field);
        expect(create).not.toHaveBeenCalled();
    });

    it('clears the price with null on update', async () => {
        const row = buildPromotion();
        jest.spyOn(Promotion, 'findByPk').mockResolvedValue(row);
        const response = await request(app).put(`/api/site-content/promotions/${row.id}`).set('Authorization', bearer('manager'))
            .send({ priceAmount: null, highlightTh: ' ส่วนลด 20% ', finePrintTh: '' });
        expect(response.status).toBe(200);
        expect(row.update).toHaveBeenCalledWith({ priceAmount: null, highlightTh: 'ส่วนลด 20%', finePrintTh: null });
    });
});

describe('testimonial validation', () => {
    const post = (body) => request(app).post('/api/site-content/testimonials').set('Authorization', bearer('manager')).send(body);

    it('accepts a testimonial without a star rating or English text', async () => {
        jest.spyOn(Testimonial, 'max').mockResolvedValue(20);
        const create = jest.spyOn(Testimonial, 'create').mockImplementation(async (value) => buildTestimonial(value));

        const response = await post({ authorNameTh: ' คุณวิทยา ', quoteTh: ' บริการดี ', quoteEn: '', rating: null });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({ authorNameTh: 'คุณวิทยา', quoteTh: 'บริการดี', quoteEn: null, rating: null, sortOrder: 30 });
    });

    it.each([
        [{ quoteTh: 'x' }, 'authorNameTh'],
        [{ authorNameTh: 'x' }, 'quoteTh'],
        [{ authorNameTh: 'x'.repeat(81), quoteTh: 'x' }, 'authorNameTh'],
        [{ authorNameTh: 'x', quoteTh: 'x'.repeat(601) }, 'quoteTh'],
        [{ authorNameTh: 'x', quoteTh: 'x', serviceEn: 'x'.repeat(101) }, 'serviceEn'],
        [{ authorNameTh: 'x', quoteTh: 'x', rating: 0 }, 'rating'],
        [{ authorNameTh: 'x', quoteTh: 'x', rating: 6 }, 'rating'],
        [{ authorNameTh: 'x', quoteTh: 'x', rating: 4.5 }, 'rating']
    ])('rejects %j on %s', async (body, field) => {
        const create = jest.spyOn(Testimonial, 'create');
        const response = await post(body);
        expect(response.status).toBe(400);
        expect(response.body.details.map((detail) => detail.field)).toContain(field);
        expect(create).not.toHaveBeenCalled();
    });
});
