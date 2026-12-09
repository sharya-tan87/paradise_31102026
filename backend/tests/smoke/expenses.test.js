const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { Op } = require('sequelize');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'expenses-test-secret';

const app = require('../../app');
const { Expense, TokenBlacklist, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const buildUser = (role) => User.build({
    id: crypto.randomUUID(),
    username: `${role}.user`,
    email: `${role}@clinic.test`,
    role,
    active: true,
    firstName: 'Test',
    lastName: role
});

const bearerFor = (user) => `Bearer ${jwt.sign({ userId: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;

const buildExpense = (overrides = {}) => Expense.build({
    id: crypto.randomUUID(),
    expenseDate: '2026-12-01',
    category: 'Supplies',
    description: 'Gloves',
    amount: '120.00',
    vendor: null,
    receiptUrl: null,
    ...overrides
});

const VALID = { expenseDate: '2026-12-01', category: 'Supplies', description: 'Gloves', amount: 123.45 };

let manager;

/** Authenticates `user`; Expense.findByPk returns `expense` (or null). */
const stub = ({ user = manager, expense = null } = {}) => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => (id === user.id ? user : null));
    jest.spyOn(Expense, 'findByPk').mockImplementation(async (id) => (expense && id === expense.id ? expense : null));
    if (expense) {
        jest.spyOn(expense, 'update').mockImplementation(async (changes) => expense.set(changes));
        jest.spyOn(expense, 'destroy').mockResolvedValue(undefined);
    }
    return jest.spyOn(Expense, 'create').mockImplementation(async (values) => buildExpense(values));
};

const as = (user, method, path) => request(app)[method](path).set('Authorization', bearerFor(user));

const fieldsOf = (response) => response.body.details.map((detail) => detail.field);

beforeEach(() => {
    manager = buildUser('manager');
});

afterEach(() => jest.restoreAllMocks());

describe('expense access control', () => {
    it('requires authentication', async () => {
        const response = await request(app).get('/api/expenses');
        expect(response.status).toBe(401);
    });

    it.each(['patient', 'dentist'])('refuses a %s on every expense route', async (role) => {
        const user = buildUser(role);
        const expense = buildExpense();
        const create = stub({ user, expense });
        const findAll = jest.spyOn(Expense, 'findAll');

        const responses = await Promise.all([
            as(user, 'get', '/api/expenses'),
            as(user, 'post', '/api/expenses').send(VALID),
            as(user, 'patch', `/api/expenses/${expense.id}`).send({ amount: 1 }),
            as(user, 'delete', `/api/expenses/${expense.id}`)
        ]);

        responses.forEach((response) => expect(response.status).toBe(403));
        expect(findAll).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
        expect(expense.update).not.toHaveBeenCalled();
        expect(expense.destroy).not.toHaveBeenCalled();
    });

    it.each(['staff', 'manager', 'admin'])('lets a %s list expenses', async (role) => {
        const user = buildUser(role);
        stub({ user });
        jest.spyOn(Expense, 'findAll').mockResolvedValue([buildExpense()]);

        const response = await as(user, 'get', '/api/expenses');

        expect(response.status).toBe(200);
        expect(response.body).toHaveLength(1);
    });
});

describe('GET /api/expenses', () => {
    it('filters by category and an inclusive date range, newest first', async () => {
        stub();
        const findAll = jest.spyOn(Expense, 'findAll').mockResolvedValue([]);

        const response = await as(manager, 'get', '/api/expenses?category=Rent&startDate=2026-12-01&endDate=2026-12-31');

        expect(response.status).toBe(200);
        const { where, order } = findAll.mock.calls[0][0];
        expect(where.category).toBe('Rent');
        expect(where.expenseDate[Op.gte]).toBe('2026-12-01');
        expect(where.expenseDate[Op.lte]).toBe('2026-12-31');
        expect(order[0]).toEqual(['expenseDate', 'DESC']);
    });

    it.each([
        ['an unknown category', 'category=Bribes', 'category'],
        ['an impossible date', 'startDate=2026-02-30', 'startDate'],
        ['a date with a time part', 'endDate=2026-12-01T00:00:00Z', 'endDate'],
        ['an end date before the start date', 'startDate=2026-12-05&endDate=2026-12-01', 'endDate'],
        ['an unknown parameter', 'limit=5', 'limit']
    ])('rejects %s', async (_label, query, field) => {
        stub();
        const findAll = jest.spyOn(Expense, 'findAll');

        const response = await as(manager, 'get', `/api/expenses?${query}`);

        expect(response.status).toBe(400);
        expect(fieldsOf(response)).toEqual([field]);
        expect(findAll).not.toHaveBeenCalled();
    });
});

describe('POST /api/expenses', () => {
    it('stores the amount as a 2-decimal string and empty optional text as NULL', async () => {
        const create = stub();

        const response = await as(manager, 'post', '/api/expenses')
            .send({ ...VALID, description: '  Gloves  ', vendor: '', receiptUrl: '' });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith({
            expenseDate: '2026-12-01',
            category: 'Supplies',
            description: 'Gloves',
            amount: '123.45',
            vendor: null,
            receiptUrl: null
        });
        expect(response.body.amount).toBe('123.45');
    });

    it('reports every missing required field', async () => {
        const create = stub();

        const response = await as(manager, 'post', '/api/expenses').send({});

        expect(response.status).toBe(400);
        expect(fieldsOf(response)).toEqual(['expenseDate', 'category', 'description', 'amount']);
        expect(create).not.toHaveBeenCalled();
    });

    it.each([
        ['a zero amount', { amount: 0 }, 'amount'],
        ['a negative amount', { amount: -5 }, 'amount'],
        ['an amount sent as a string', { amount: '12.50' }, 'amount'],
        ['an amount with more than 2 decimals', { amount: 1.005 }, 'amount'],
        ['an amount that does not fit DECIMAL(10,2)', { amount: 100000000 }, 'amount'],
        ['an impossible date', { expenseDate: '2026-02-30' }, 'expenseDate'],
        ['a date in another format', { expenseDate: '01/12/2026' }, 'expenseDate'],
        ['an unknown category', { category: 'Bribes' }, 'category'],
        ['a blank description', { description: '   ' }, 'description'],
        ['a description over 2000 characters', { description: 'x'.repeat(2001) }, 'description'],
        ['a vendor over 255 characters', { vendor: 'x'.repeat(256) }, 'vendor'],
        ['a receipt link that is not http(s)', { receiptUrl: 'javascript:alert(1)' }, 'receiptUrl'],
        ['an unknown field', { id: crypto.randomUUID() }, 'id']
    ])('rejects %s', async (_label, override, field) => {
        const create = stub();

        const response = await as(manager, 'post', '/api/expenses').send({ ...VALID, ...override });

        expect(response.status).toBe(400);
        expect(fieldsOf(response)).toEqual([field]);
        expect(create).not.toHaveBeenCalled();
    });
});

describe('PATCH /api/expenses/:id', () => {
    it('updates only the fields that were sent', async () => {
        const expense = buildExpense({ vendor: 'Dental Depot' });
        stub({ expense });

        const response = await as(manager, 'patch', `/api/expenses/${expense.id}`).send({ amount: 200.5, vendor: null });

        expect(response.status).toBe(200);
        expect(expense.update).toHaveBeenCalledWith({ amount: '200.50', vendor: null });
        expect(response.body).toMatchObject({ amount: '200.50', vendor: null, description: 'Gloves' });
    });

    it.each([
        ['an empty body', {}],
        ['a zero amount', { amount: 0 }],
        ['a null description', { description: null }]
    ])('rejects %s', async (_label, body) => {
        const expense = buildExpense();
        stub({ expense });

        const response = await as(manager, 'patch', `/api/expenses/${expense.id}`).send(body);

        expect(response.status).toBe(400);
        expect(expense.update).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown expense', async () => {
        stub();

        const response = await as(manager, 'patch', `/api/expenses/${crypto.randomUUID()}`).send({ amount: 5 });

        expect(response.status).toBe(404);
    });
});

describe('DELETE /api/expenses/:id', () => {
    it('deletes the expense', async () => {
        const expense = buildExpense();
        stub({ expense });

        const response = await as(manager, 'delete', `/api/expenses/${expense.id}`);

        expect(response.status).toBe(200);
        expect(expense.destroy).toHaveBeenCalledTimes(1);
    });

    it('answers 404 for an unknown expense', async () => {
        stub();

        const response = await as(manager, 'delete', `/api/expenses/${crypto.randomUUID()}`);

        expect(response.status).toBe(404);
    });
});
