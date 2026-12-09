const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'inventory-movements-test-secret';

const app = require('../../app');
const { InventoryItem, InventoryMovement, TokenBlacklist, User, sequelize } = require('../../models');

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

const buildItem = (overrides = {}) => InventoryItem.build({
    id: crypto.randomUUID(),
    itemName: 'Gloves (M)',
    quantity: 10,
    reorderLevel: 5,
    unitCost: '120.00',
    supplier: null,
    ...overrides
});

let staff;
let transactionSpy;
let lockOptions;

/** Authenticates `user`; InventoryItem.findByPk returns `item` (or null) and records its options. */
const stub = ({ user = staff, item = null } = {}) => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => (id === user.id ? user : null));
    lockOptions = [];
    jest.spyOn(InventoryItem, 'findByPk').mockImplementation(async (id, options) => {
        lockOptions.push(options);
        return item && id === item.id ? item : null;
    });
    transactionSpy = jest.spyOn(sequelize, 'transaction')
        .mockImplementation(async (callback) => callback({ LOCK: { UPDATE: 'UPDATE' } }));
    if (item) {
        jest.spyOn(item, 'update').mockImplementation(async (changes) => item.set(changes));
    }
    return jest.spyOn(InventoryMovement, 'create').mockImplementation(async (values) => InventoryMovement.build({
        id: crypto.randomUUID(),
        created_at: new Date(),
        ...values
    }));
};

beforeEach(() => {
    staff = buildUser('staff');
});

afterEach(() => jest.restoreAllMocks());

const post = (item, body, user = staff) => request(app)
    .post(`/api/inventory/${item.id}/movements`)
    .set('Authorization', bearerFor(user))
    .send(body);

describe('POST /api/inventory/:id/movements', () => {
    it('stock-in adds to the balance under a row lock and records who did it', async () => {
        const item = buildItem({ quantity: 10 });
        const create = stub({ item });

        const response = await post(item, { type: 'in', quantity: 25, note: '  Delivery #12  ' });

        expect(response.status).toBe(201);
        expect(response.body.item.quantity).toBe(35);
        expect(response.body.movement).toMatchObject({ type: 'in', quantity: 25, balanceAfter: 35, note: 'Delivery #12' });
        expect(item.update).toHaveBeenCalledWith({ quantity: 35 }, expect.objectContaining({ transaction: expect.anything() }));
        expect(create).toHaveBeenCalledWith(expect.objectContaining({
            itemId: item.id, type: 'in', quantity: 25, balanceAfter: 35, performedBy: staff.id
        }), expect.objectContaining({ transaction: expect.anything() }));
        expect(transactionSpy).toHaveBeenCalledTimes(1);
        expect(lockOptions[0]).toEqual(expect.objectContaining({ lock: 'UPDATE' }));
    });

    it('stock-out subtracts and stores a negative change; an empty note is stored as null', async () => {
        const item = buildItem({ quantity: 10 });
        stub({ item });

        const response = await post(item, { type: 'out', quantity: 10, note: '' });

        expect(response.status).toBe(201);
        expect(response.body.item.quantity).toBe(0);
        expect(response.body.movement).toMatchObject({ type: 'out', quantity: -10, balanceAfter: 0, note: null });
    });

    it('rejects a stock-out larger than the balance with 409 and changes nothing', async () => {
        const item = buildItem({ quantity: 3 });
        const create = stub({ item });

        const response = await post(item, { type: 'out', quantity: 4 });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ success: false, code: 'INSUFFICIENT_STOCK' });
        expect(response.body.details).toEqual([expect.objectContaining({ field: 'quantity' })]);
        expect(item.update).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it('adjust sets the counted balance, stores the signed difference and requires a note', async () => {
        const item = buildItem({ quantity: 10 });
        stub({ item });

        const missingNote = await post(item, { type: 'adjust', quantity: 7 });
        expect(missingNote.status).toBe(400);
        expect(missingNote.body.details).toEqual([expect.objectContaining({ field: 'note' })]);

        const response = await post(item, { type: 'adjust', quantity: 7, note: 'Stock count' });
        expect(response.status).toBe(201);
        expect(response.body.movement).toMatchObject({ type: 'adjust', quantity: -3, balanceAfter: 7 });
        expect(response.body.item.quantity).toBe(7);
    });

    it('rejects an adjustment that changes nothing', async () => {
        const item = buildItem({ quantity: 10 });
        const create = stub({ item });

        const response = await post(item, { type: 'adjust', quantity: 10, note: 'Count' });

        expect(response.status).toBe(400);
        expect(create).not.toHaveBeenCalled();
    });

    it.each([
        ['zero', { type: 'in', quantity: 0 }, 'quantity'],
        ['negative', { type: 'out', quantity: -2 }, 'quantity'],
        ['fraction', { type: 'in', quantity: 1.5 }, 'quantity'],
        ['numeric string', { type: 'in', quantity: '5' }, 'quantity'],
        ['above the per-movement maximum', { type: 'in', quantity: 100001 }, 'quantity'],
        ['unknown type', { type: 'transfer', quantity: 1 }, 'type'],
        ['note too long', { type: 'in', quantity: 1, note: 'x'.repeat(256) }, 'note']
    ])('rejects %s with 400 before touching the item', async (_label, body, field) => {
        const item = buildItem();
        const create = stub({ item });

        const response = await post(item, body);

        expect(response.status).toBe(400);
        expect(response.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
        expect(transactionSpy).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown item', async () => {
        stub();

        const response = await post({ id: crypto.randomUUID() }, { type: 'in', quantity: 1 });

        expect(response.status).toBe(404);
    });

    it('allows the same roles as other inventory writes (dentists and patients are refused)', async () => {
        const item = buildItem();
        for (const role of ['dentist', 'patient']) {
            const user = buildUser(role);
            stub({ user, item });
            const response = await post(item, { type: 'in', quantity: 1 }, user);
            expect(response.status).toBe(403);
            jest.restoreAllMocks();
        }
        const manager = buildUser('manager');
        stub({ user: manager, item });
        expect((await post(item, { type: 'in', quantity: 1 }, manager)).status).toBe(201);
    });

    it('requires authentication', async () => {
        const response = await request(app).post(`/api/inventory/${crypto.randomUUID()}/movements`).send({ type: 'in', quantity: 1 });
        expect(response.status).toBe(401);
    });
});

describe('GET /api/inventory/:id/movements', () => {
    it('lists the item\'s movements newest first with pagination and the performer\'s safe fields', async () => {
        const item = buildItem({ quantity: 7 });
        stub({ item });
        const findAndCountAll = jest.spyOn(InventoryMovement, 'findAndCountAll').mockResolvedValue({
            count: 41,
            rows: [InventoryMovement.build({ id: crypto.randomUUID(), itemId: item.id, type: 'out', quantity: -3, balanceAfter: 7 })]
        });

        const response = await request(app)
            .get(`/api/inventory/${item.id}/movements?page=2&limit=20`)
            .set('Authorization', bearerFor(staff));

        expect(response.status).toBe(200);
        expect(response.body.pagination).toEqual({ total: 41, page: 2, limit: 20, totalPages: 3 });
        expect(response.body.item).toMatchObject({ id: item.id, quantity: 7 });
        expect(response.body.data).toHaveLength(1);
        const query = findAndCountAll.mock.calls[0][0];
        expect(query).toMatchObject({ where: { itemId: item.id }, limit: 20, offset: 20 });
        expect(query.order[0]).toEqual(['created_at', 'DESC']);
        expect(query.include[0].attributes).toEqual(['id', 'username', 'firstName', 'lastName']);
    });

    it('rejects an invalid page size', async () => {
        const item = buildItem();
        stub({ item });

        const response = await request(app)
            .get(`/api/inventory/${item.id}/movements?limit=1000`)
            .set('Authorization', bearerFor(staff));

        expect(response.status).toBe(400);
    });

    it('returns 404 for an unknown item', async () => {
        stub();
        const response = await request(app)
            .get(`/api/inventory/${crypto.randomUUID()}/movements`)
            .set('Authorization', bearerFor(staff));
        expect(response.status).toBe(404);
    });
});

describe('Item create / edit and the balance', () => {
    it('records the starting quantity of a new item as its first stock-in', async () => {
        const create = stub();
        jest.spyOn(InventoryItem, 'create').mockImplementation(async (values) => buildItem(values));

        const response = await request(app)
            .post('/api/inventory')
            .set('Authorization', bearerFor(staff))
            .send({ itemName: 'Masks', quantity: 50, reorderLevel: 10, unitCost: 2.5 });

        expect(response.status).toBe(201);
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'in', quantity: 50, balanceAfter: 50, performedBy: staff.id }), expect.anything());
    });

    it('records no movement for a new item that starts empty', async () => {
        const create = stub();
        jest.spyOn(InventoryItem, 'create').mockImplementation(async (values) => buildItem(values));

        const response = await request(app)
            .post('/api/inventory')
            .set('Authorization', bearerFor(staff))
            .send({ itemName: 'Masks', quantity: 0, reorderLevel: 10, unitCost: 2.5 });

        expect(response.status).toBe(201);
        expect(create).not.toHaveBeenCalled();
    });

    it('refuses to set the quantity by editing the item', async () => {
        const item = buildItem();
        stub({ item });

        const response = await request(app)
            .patch(`/api/inventory/${item.id}`)
            .set('Authorization', bearerFor(staff))
            .send({ itemName: 'Gloves (L)', quantity: 99 });

        expect(response.status).toBe(400);
        expect(response.body.details).toEqual([expect.objectContaining({ field: 'quantity' })]);
        expect(item.update).not.toHaveBeenCalled();
    });

    it('still edits the other fields', async () => {
        const item = buildItem();
        stub({ item });

        const response = await request(app)
            .patch(`/api/inventory/${item.id}`)
            .set('Authorization', bearerFor(staff))
            .send({ itemName: 'Gloves (L)', reorderLevel: 8 });

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ itemName: 'Gloves (L)', reorderLevel: 8, quantity: 10 });
    });
});
