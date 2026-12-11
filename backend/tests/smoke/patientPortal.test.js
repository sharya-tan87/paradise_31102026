const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed with an in-memory fake that evaluates the `where` clauses the controllers
// build, so these tests never open a database connection but still prove row scoping.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'patient-portal-test-secret';

const { Op, UniqueConstraintError, Utils } = require('sequelize');
const app = require('../../app');
const {
    Appointment, AppointmentRequest, Invoice, Patient, Procedure, TokenBlacklist, Treatment, User, sequelize
} = require('../../models');
const { todayInClinic, addDays } = require('../../services/clinicCalendar');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

// ---------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------

const makeUser = (username, role, extra = {}) => ({
    id: crypto.randomUUID(), username, role, active: true,
    email: `${username}@example.com`, firstName: username, lastName: 'Test', ...extra
});

const users = {
    me: makeUser('portal-me', 'patient', { email: 'Me@Example.com' }),
    other: makeUser('portal-other', 'patient'),
    unlinked: makeUser('portal-unlinked', 'patient', { email: 'lonely@example.com' }),
    inactivePatientUser: makeUser('portal-off', 'patient', { active: false }),
    staff: makeUser('desk', 'staff'),
    dentist: makeUser('drsmile', 'dentist', { firstName: 'Somchai', lastName: 'Smile' }),
    admin: makeUser('root', 'admin')
};
const userById = () => new Map(Object.values(users).map((user) => [user.id, user]));

const today = todayInClinic();
const DENTIST = { firstName: 'Somchai', lastName: 'Smile' };

let patients;
let appointments;
let treatments;
let invoices;
let procedures;
let requests;

const resetData = () => {
    patients = [
        { id: 'p-me', hn: 'HN-00001', title: 'Ms.', firstName: 'Mai', lastName: 'Jaidee', dateOfBirth: '1990-01-01', gender: 'female', phone: '0812345678', email: 'mai@example.com', address: 'Phuket', medicalHistory: 'SECRET-HISTORY', active: true, userId: users.me.id },
        { id: 'p-other', hn: 'HN-00002', title: 'Mr.', firstName: 'Other', lastName: 'Person', dateOfBirth: '1980-01-01', gender: 'male', phone: '0899999999', email: 'other@example.com', address: 'Bangkok', active: true, userId: users.other.id }
    ];
    appointments = [
        { id: 'a-me-future', patientHN: 'HN-00001', appointmentDate: addDays(today, 3), startTime: '10:00:00', endTime: '10:30:00', serviceType: 'Cleaning', status: 'confirmed', active: true, notes: 'INTERNAL-NOTE', createdBy: users.staff.id, dentist: DENTIST },
        { id: 'a-me-today', patientHN: 'HN-00001', appointmentDate: today, startTime: '16:00:00', endTime: '16:30:00', serviceType: 'Check-up', status: 'scheduled', active: true, notes: 'INTERNAL-NOTE', dentist: null },
        { id: 'a-me-past', patientHN: 'HN-00001', appointmentDate: addDays(today, -10), startTime: '09:00:00', endTime: '09:30:00', serviceType: 'Filling', status: 'completed', active: true, notes: 'INTERNAL-NOTE', dentist: DENTIST },
        { id: 'a-me-cancelled-future', patientHN: 'HN-00001', appointmentDate: addDays(today, 5), startTime: '11:00:00', endTime: '11:30:00', serviceType: 'Whitening', status: 'cancelled', active: true, dentist: DENTIST },
        { id: 'a-me-inactive', patientHN: 'HN-00001', appointmentDate: addDays(today, 4), startTime: '11:00:00', endTime: '11:30:00', serviceType: 'Hidden', status: 'scheduled', active: false, dentist: DENTIST },
        { id: 'a-other', patientHN: 'HN-00002', appointmentDate: addDays(today, 2), startTime: '13:00:00', endTime: '13:30:00', serviceType: 'Other service', status: 'scheduled', active: true, dentist: DENTIST }
    ];
    treatments = [
        { id: 't-me-old', patientHN: 'HN-00001', treatmentDate: addDays(today, -30), description: 'Exam', procedureCodes: '["D0120"]', toothNumbers: null, status: 'completed', clinicalNotes: 'CLINICAL-SECRET', estimatedCost: '500.00', created_at: new Date(1), dentist: DENTIST },
        { id: 't-me-new', patientHN: 'HN-00001', treatmentDate: addDays(today, -10), description: 'Filling', procedureCodes: ['D2391'], toothNumbers: [14, '15'], status: 'completed', clinicalNotes: 'CLINICAL-SECRET', estimatedCost: '1200.00', created_at: new Date(2), dentist: DENTIST },
        { id: 't-other', patientHN: 'HN-00002', treatmentDate: addDays(today, -5), description: 'Other treatment', procedureCodes: [], toothNumbers: [], status: 'completed', clinicalNotes: 'OTHER-SECRET', created_at: new Date(3), dentist: DENTIST }
    ];
    invoices = [
        { id: 'i-me-paid', invoiceNumber: 'INV-2026-00001', patientHN: 'HN-00001', invoiceDate: addDays(today, -30), dueDate: null, lineItems: [{ treatmentId: 't-me-old', description: 'Exam', date: addDays(today, -30), cost: 500 }], totalAmount: '500.00', amountPaid: '500.00', paymentStatus: 'paid', created_at: new Date(1), payments: [{ amount: '500.00', paymentDate: addDays(today, -30), paymentMethod: 'cash', receivedBy: users.staff.id }] },
        // lineItems stored as a JSON string, the way MariaDB may return a JSON (LONGTEXT) column.
        { id: 'i-me-partial', invoiceNumber: 'INV-2026-00002', patientHN: 'HN-00001', invoiceDate: addDays(today, -10), dueDate: addDays(today, 20), lineItems: JSON.stringify([{ treatmentId: 't-me-new', description: 'Filling', date: addDays(today, -10), cost: '1221.96' }]), subtotal: '1221.96', discount: '100.00', vatIncluded: true, taxAmount: '78.54', totalAmount: '1200.50', amountPaid: '200.25', paymentStatus: 'partially-paid', created_at: new Date(2), payments: [{ amount: '200.25', paymentDate: addDays(today, -9), paymentMethod: 'promptpay' }] },
        { id: 'i-other', invoiceNumber: 'INV-2026-00003', patientHN: 'HN-00002', invoiceDate: addDays(today, -5), lineItems: [], totalAmount: '9999.00', amountPaid: '0.00', paymentStatus: 'unpaid', created_at: new Date(3), payments: [] }
    ];
    // The clinic's procedure list; the portal may see only names, and only for codes in the caller's records.
    procedures = [
        { code: 'D0120', label: 'Periodic Oral Evaluation', labelTh: 'ตรวจสุขภาพช่องปากตามระยะ', patientLabel: 'Routine check-up', patientLabelTh: 'ตรวจสุขภาพช่องปาก', price: '500.00', active: false, sortOrder: 10 },
        { code: 'D1110', label: 'Prophylaxis (Adult)', labelTh: null, patientLabel: 'Scale and clean', patientLabelTh: null, price: '800.00', active: true, sortOrder: 20 }
    ];
    requests = [
        { requestId: 'REQ-2026-00001', email: 'me@example.com', phone: '0811111111', notes: 'REQ-NOTE', ipAddress: '10.0.0.1', userAgent: 'UA', preferredDate: addDays(today, 8), preferredTime: 'morning', serviceType: 'Cleaning', status: 'pending', appointmentId: null, created_at: new Date('2026-12-01T00:00:00Z') },
        { requestId: 'REQ-2026-00002', email: 'MAI@example.com', preferredDate: addDays(today, 9), preferredTime: 'afternoon', serviceType: 'Check-up', status: 'contacted', appointmentId: null, created_at: new Date('2026-12-02T00:00:00Z') },
        { requestId: 'REQ-2026-00003', email: 'me@example.com', preferredDate: addDays(today, 9), preferredTime: 'afternoon', serviceType: 'Converted', status: 'confirmed', appointmentId: 'a-me-future', created_at: new Date() },
        { requestId: 'REQ-2026-00004', email: 'me@example.com', preferredDate: addDays(today, 9), preferredTime: 'afternoon', serviceType: 'Cancelled', status: 'cancelled', appointmentId: null, created_at: new Date() },
        { requestId: 'REQ-2026-00005', email: 'other@example.com', preferredDate: addDays(today, 9), preferredTime: 'afternoon', serviceType: 'Someone else', status: 'pending', appointmentId: null, created_at: new Date() },
        { requestId: 'REQ-2026-00006', email: 'Lonely@Example.com', preferredDate: addDays(today, 9), preferredTime: 'morning', serviceType: 'Unlinked request', status: 'pending', appointmentId: null, created_at: new Date() }
    ];
};

// ---------------------------------------------------------------------------------------------
// Minimal evaluator for the Sequelize where clauses used by the portal and linking code
// ---------------------------------------------------------------------------------------------

const matchesValue = (actual, condition) => {
    if (condition === null) return actual === null || actual === undefined;
    if (typeof condition !== 'object' || condition instanceof Date) return actual === condition;
    return Reflect.ownKeys(condition).every((op) => {
        const expected = condition[op];
        switch (op) {
            case Op.eq: return matchesValue(actual, expected);
            case Op.ne: return actual !== expected;
            case Op.in: return expected.includes(actual);
            case Op.notIn: return !expected.includes(actual);
            case Op.gt: return actual > expected;
            case Op.gte: return actual >= expected;
            case Op.lt: return actual < expected;
            case Op.lte: return actual <= expected;
            default: throw new Error(`Fake where: unsupported operator ${String(op)}`);
        }
    });
};

const matches = (row, where = {}) => {
    if (where instanceof Utils.Where) {
        // sequelize.where(fn('LOWER', col('x')), { [Op.in]: [...] })
        const column = where.attribute.args[0].col;
        return matchesValue(String(row[column] ?? '').toLowerCase(), where.logic);
    }
    return Reflect.ownKeys(where).every((key) => {
        if (key === Op.and) return where[key].every((clause) => matches(row, clause));
        if (key === Op.or) return where[key].some((clause) => matches(row, clause));
        return matchesValue(row[key], where[key]);
    });
};

/** Applies the top-level [column, direction] entries of `order` (include orderings are skipped). */
const sortBy = (rows, order = []) => {
    const keys = order.filter((entry) => typeof entry[0] === 'string');
    return [...rows].sort((a, b) => {
        for (const [column, direction] of keys) {
            const x = a[column] instanceof Date ? a[column].getTime() : a[column];
            const y = b[column] instanceof Date ? b[column].getTime() : b[column];
            if (x === y) continue;
            const ascending = x < y ? -1 : 1;
            return direction === 'DESC' ? -ascending : ascending;
        }
        return 0;
    });
};

const findAllIn = (getRows) => async (options = {}) =>
    sortBy(getRows().filter((row) => matches(row, options.where)), options.order).slice(0, options.limit ?? Infinity);
const findOneIn = (getRows) => async (options = {}) => getRows().find((row) => matches(row, options.where)) ?? null;

const transactionHandle = { LOCK: { UPDATE: 'UPDATE' } };

const stubModels = () => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => userById().get(id) ?? null);
    jest.spyOn(Patient, 'findOne').mockImplementation(findOneIn(() => patients));
    jest.spyOn(Appointment, 'findAll').mockImplementation(findAllIn(() => appointments));
    jest.spyOn(Treatment, 'findAll').mockImplementation(findAllIn(() => treatments));
    jest.spyOn(Invoice, 'findAll').mockImplementation(findAllIn(() => invoices));
    jest.spyOn(Procedure, 'findAll').mockImplementation(findAllIn(() => procedures));
    jest.spyOn(AppointmentRequest, 'findAll').mockImplementation(findAllIn(() => requests));
    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transactionHandle));
};

const bearer = (user) => `Bearer ${jwt.sign({ userId: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
const get = (path, user) => {
    const req = request(app).get(path);
    return user ? req.set('Authorization', bearer(user)) : req;
};

const PORTAL_PATHS = ['/api/portal/me', '/api/portal/appointments', '/api/portal/treatments', '/api/portal/invoices'];
const FORBIDDEN_TEXT = ['INTERNAL-NOTE', 'CLINICAL-SECRET', 'OTHER-SECRET', 'SECRET-HISTORY', 'REQ-NOTE', '10.0.0.1', 'HN-00002', 'Other service', 'Other treatment', 'INV-2026-00003', 'Someone else'];

beforeEach(() => {
    resetData();
    stubModels();
});

// ---------------------------------------------------------------------------------------------
// Access control
// ---------------------------------------------------------------------------------------------

describe('patient portal access control', () => {
    it.each(PORTAL_PATHS)('%s requires authentication (401)', async (path) => {
        const response = await get(path);
        expect(response.status).toBe(401);
    });

    it.each(PORTAL_PATHS)('%s is forbidden to staff, dentists and admins (403)', async (path) => {
        for (const user of [users.staff, users.dentist, users.admin]) {
            const response = await get(path, user);
            expect(response.status).toBe(403);
            expect(response.body.success).toBe(false);
        }
    });

    it('rejects a deactivated patient account (401)', async () => {
        const response = await get('/api/portal/me', users.inactivePatientUser);
        expect(response.status).toBe(401);
    });

    it('ignores any HN or user id supplied by the client', async () => {
        const response = await get(`/api/portal/treatments?hn=HN-00002&userId=${users.other.id}`, users.me);
        expect(response.status).toBe(200);
        expect(response.body.data.treatments.map((t) => t.id)).toEqual(['t-me-new', 't-me-old']);
        expect(Patient.findOne.mock.calls.every(([options]) => options.where.userId === users.me.id)).toBe(true);
    });
});

// ---------------------------------------------------------------------------------------------
// Unlinked account
// ---------------------------------------------------------------------------------------------

describe('an account not linked to a patient record', () => {
    it('gets linked:false with empty lists, not an error', async () => {
        const [me, appts, treats, invs] = await Promise.all(PORTAL_PATHS.map((path) => get(path, users.unlinked)));

        expect(me.status).toBe(200);
        expect(me.body).toEqual({
            success: true,
            data: {
                user: { id: users.unlinked.id, username: 'portal-unlinked', email: 'lonely@example.com', firstName: 'portal-unlinked', lastName: 'Test' },
                patient: null
            }
        });
        expect(appts.status).toBe(200);
        expect(appts.body.data).toMatchObject({ linked: false, upcoming: [], past: [] });
        // Open requests are still matched on the account's own email (case-insensitive).
        expect(appts.body.data.requests.map((r) => r.requestId)).toEqual(['REQ-2026-00006']);
        expect(treats.body).toEqual({ success: true, data: { linked: false, treatments: [] } });
        expect(invs.body).toEqual({ success: true, data: { linked: false, outstandingBalance: 0, invoices: [] } });
        expect(Appointment.findAll).not.toHaveBeenCalled();
        expect(Treatment.findAll).not.toHaveBeenCalled();
        expect(Invoice.findAll).not.toHaveBeenCalled();
    });

    it('treats a link to a deactivated patient record as unlinked', async () => {
        patients[0].active = false;
        const response = await get('/api/portal/invoices', users.me);
        expect(response.body.data).toEqual({ linked: false, outstandingBalance: 0, invoices: [] });
    });
});

// ---------------------------------------------------------------------------------------------
// Linked account: only own data, only allowed fields
// ---------------------------------------------------------------------------------------------

describe('a linked patient', () => {
    it('GET /me returns the account and the allow-listed patient profile', async () => {
        const response = await get('/api/portal/me', users.me);
        expect(response.status).toBe(200);
        expect(response.body.data.patient).toEqual({
            hn: 'HN-00001', title: 'Ms.', firstName: 'Mai', lastName: 'Jaidee', dateOfBirth: '1990-01-01',
            gender: 'female', phone: '0812345678', email: 'mai@example.com', address: 'Phuket'
        });
        expect(Object.keys(response.body.data.user).sort()).toEqual(['email', 'firstName', 'id', 'lastName', 'username']);
    });

    it('GET /appointments splits upcoming and past and shows only own active appointments', async () => {
        const response = await get('/api/portal/appointments', users.me);
        expect(response.status).toBe(200);
        const { data } = response.body;

        expect(data.linked).toBe(true);
        expect(data.upcoming.map((a) => a.id)).toEqual(['a-me-today', 'a-me-future']);
        // Cancelled appointments go to past even when dated in the future; newest first.
        expect(data.past.map((a) => a.id)).toEqual(['a-me-cancelled-future', 'a-me-past']);

        const future = data.upcoming.find((a) => a.id === 'a-me-future');
        expect(future).toEqual({
            id: 'a-me-future', appointmentDate: addDays(today, 3), startTime: '10:00', endTime: '10:30',
            serviceType: 'Cleaning', status: 'confirmed', dentistName: 'Somchai Smile'
        });
        expect(data.upcoming.find((a) => a.id === 'a-me-today').dentistName).toBeNull();

        // Open, unconverted requests from the patient's or the account's email; no metadata.
        expect(data.requests.map((r) => r.requestId).sort()).toEqual(['REQ-2026-00001', 'REQ-2026-00002']);
        expect(Object.keys(data.requests[0]).sort()).toEqual(['createdAt', 'preferredDate', 'preferredTime', 'requestId', 'serviceType', 'status']);

        // Query ordering/limits as specified.
        const [upcomingQuery, pastQuery] = Appointment.findAll.mock.calls.map(([options]) => options);
        expect(upcomingQuery.order[0]).toEqual(['appointmentDate', 'ASC']);
        expect(pastQuery.order[0]).toEqual(['appointmentDate', 'DESC']);
        expect(pastQuery.limit).toBe(50);
        expect(upcomingQuery.attributes).not.toContain('notes');
    });

    it('GET /treatments returns own treatments without clinical notes or costs, arrays normalised', async () => {
        const response = await get('/api/portal/treatments', users.me);
        expect(response.status).toBe(200);
        const { treatments: list } = response.body.data;

        expect(list.map((t) => t.id)).toEqual(['t-me-new', 't-me-old']);
        expect(list[0]).toEqual({
            id: 't-me-new', treatmentDate: addDays(today, -10), description: 'Filling',
            procedureCodes: ['D2391'], toothNumbers: ['14', '15'], status: 'completed', dentistName: 'Somchai Smile'
        });
        expect(list[1].procedureCodes).toEqual(['D0120']);
        expect(list[1].toothNumbers).toEqual([]);
        expect(Treatment.findAll.mock.calls[0][0].attributes).not.toEqual(expect.arrayContaining(['clinicalNotes']));
    });

    it('GET /treatments adds names, never prices, for only the procedures in the caller\'s own records', async () => {
        const response = await get('/api/portal/treatments', users.me);
        // D2391 is not in the clinic list (unknown codes simply have no entry); an inactive D0120 still resolves.
        expect(response.body.data.procedures).toEqual([
            { code: 'D0120', label: 'Periodic Oral Evaluation', labelTh: 'ตรวจสุขภาพช่องปากตามระยะ', patientLabel: 'Routine check-up', patientLabelTh: 'ตรวจสุขภาพช่องปาก' }
        ]);
        const query = Procedure.findAll.mock.calls[0][0];
        expect(query.attributes).not.toContain('price');
        expect(JSON.stringify(response.body)).not.toContain('800');
    });

    it('GET /invoices returns own invoices with numeric money and the outstanding balance', async () => {
        const response = await get('/api/portal/invoices', users.me);
        expect(response.status).toBe(200);
        const { data } = response.body;

        expect(data.linked).toBe(true);
        expect(data.outstandingBalance).toBe(1000.25);
        // Newest first.
        expect(data.invoices.map((i) => i.invoiceNumber)).toEqual(['INV-2026-00002', 'INV-2026-00001']);

        const partial = data.invoices.find((i) => i.invoiceNumber === 'INV-2026-00002');
        expect(partial).toEqual({
            invoiceNumber: 'INV-2026-00002',
            invoiceDate: addDays(today, -10),
            dueDate: addDays(today, 20),
            lineItems: [{ description: 'Filling', date: addDays(today, -10), cost: 1221.96 }],
            subtotal: 1221.96,
            discount: 100,
            vatIncluded: true,
            taxAmount: 78.54,
            total: 1200.5,
            balance: 1000.25,
            paymentStatus: 'partially-paid',
            payments: [{ amount: 200.25, paymentDate: addDays(today, -9), paymentMethod: 'promptpay' }]
        });
        const paid = data.invoices.find((i) => i.invoiceNumber === 'INV-2026-00001');
        expect(paid.balance).toBe(0);
        // Rows without the breakdown columns still serialise as numbers.
        expect(paid).toMatchObject({ subtotal: 0, discount: 0, taxAmount: 0, vatIncluded: false });
        expect(typeof paid.total).toBe('number');
        expect(Invoice.findAll.mock.calls[0][0].order[0]).toEqual(['invoiceDate', 'DESC']);
    });

    it('never exposes another patient\'s data or internal fields on any endpoint', async () => {
        const responses = await Promise.all(PORTAL_PATHS.map((path) => get(path, users.me)));
        for (const response of responses) {
            expect(response.status).toBe(200);
            const text = JSON.stringify(response.body);
            for (const forbidden of FORBIDDEN_TEXT) {
                expect(text).not.toContain(forbidden);
            }
            expect(text).not.toMatch(/"(notes|clinicalNotes|estimatedCost|createdBy|ipAddress|userAgent|medicalHistory|phoneHash|receivedBy|userId|patientHN)"/);
        }
    });

    it('the other patient sees only their own data', async () => {
        const [appts, treats, invs] = await Promise.all([
            get('/api/portal/appointments', users.other),
            get('/api/portal/treatments', users.other),
            get('/api/portal/invoices', users.other)
        ]);
        expect(appts.body.data.upcoming.map((a) => a.id)).toEqual(['a-other']);
        expect(appts.body.data.past).toEqual([]);
        expect(appts.body.data.requests.map((r) => r.requestId)).toEqual(['REQ-2026-00005']);
        expect(treats.body.data.treatments.map((t) => t.id)).toEqual(['t-other']);
        expect(invs.body.data.invoices.map((i) => i.invoiceNumber)).toEqual(['INV-2026-00003']);
        expect(invs.body.data.outstandingBalance).toBe(9999);
    });
});

// ---------------------------------------------------------------------------------------------
// Staff linking through PATCH /api/patients/:hn
// ---------------------------------------------------------------------------------------------

describe('linking a portal account to a patient record', () => {
    const patch = (hn, body, user = users.staff) =>
        request(app).patch(`/api/patients/${hn}`).set('Authorization', bearer(user)).send(body);

    /** Makes HN-00002 updatable and records the changes it receives. */
    const updatable = () => {
        const target = patients[1];
        target.update = jest.fn(async (changes) => Object.assign(target, changes));
        target.userId = null;
        return target;
    };

    it('links a patient-role account (userId alone is a valid body)', async () => {
        const target = updatable();
        const response = await patch('HN-00002', { userId: users.unlinked.id });
        expect(response.status).toBe(200);
        expect(target.update).toHaveBeenCalledWith({ userId: users.unlinked.id }, { transaction: transactionHandle });
        expect(response.body.data.userId).toBe(users.unlinked.id);
    });

    it('links together with other field changes', async () => {
        const target = updatable();
        const response = await patch('HN-00002', { userId: users.unlinked.id, address: 'Krabi' });
        expect(response.status).toBe(200);
        expect(target.update).toHaveBeenCalledWith({ address: 'Krabi', userId: users.unlinked.id }, expect.anything());
    });

    it('unlinks with userId: null', async () => {
        const target = patients[0];
        target.update = jest.fn(async (changes) => Object.assign(target, changes));
        const response = await patch('HN-00001', { userId: null });
        expect(response.status).toBe(200);
        expect(target.update).toHaveBeenCalledWith({ userId: null }, expect.anything());
    });

    it('re-linking the same account to the same patient is allowed', async () => {
        const target = patients[0];
        target.update = jest.fn(async (changes) => Object.assign(target, changes));
        const response = await patch('HN-00001', { userId: users.me.id });
        expect(response.status).toBe(200);
    });

    it.each([
        ['a staff account', () => users.staff.id, 'patient role'],
        ['a dentist account', () => users.dentist.id, 'patient role'],
        ['a deactivated account', () => users.inactivePatientUser.id, 'deactivated'],
        ['an unknown user', () => crypto.randomUUID(), 'User not found']
    ])('rejects %s with 400', async (_label, userId, message) => {
        const target = updatable();
        const response = await patch('HN-00002', { userId: userId() });
        expect(response.status).toBe(400);
        expect(response.body.details).toEqual([expect.objectContaining({ field: 'userId', message: expect.stringContaining(message) })]);
        expect(target.update).not.toHaveBeenCalled();
    });

    it('rejects a malformed userId with 400', async () => {
        updatable();
        const response = await patch('HN-00002', { userId: 'not-a-uuid' });
        expect(response.status).toBe(400);
    });

    it('returns 409 when the account is already linked to a different patient', async () => {
        const target = updatable();
        const response = await patch('HN-00002', { userId: users.me.id });
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PORTAL_USER_ALREADY_LINKED');
        expect(response.body.message).toContain('HN-00001');
        expect(target.update).not.toHaveBeenCalled();
    });

    it('returns 409 when a concurrent link wins the unique index', async () => {
        const target = updatable();
        target.update = jest.fn().mockRejectedValue(new UniqueConstraintError({ fields: { userId: users.unlinked.id } }));
        const response = await patch('HN-00002', { userId: users.unlinked.id });
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PORTAL_USER_ALREADY_LINKED');
    });

    it('still requires at least one field when userId is absent', async () => {
        updatable();
        const response = await patch('HN-00002', {});
        expect(response.status).toBe(400);
    });

    it('is not available to patient accounts', async () => {
        updatable();
        const response = await patch('HN-00002', { userId: users.unlinked.id }, users.unlinked);
        expect(response.status).toBe(403);
    });

    it('GET /api/patients/:hn includes userId', async () => {
        Patient.findOne.mockResolvedValue(Patient.build({ ...patients[0] }));
        const response = await request(app).get('/api/patients/HN-00001').set('Authorization', bearer(users.staff));
        expect(response.status).toBe(200);
        expect(response.body.data.userId).toBe(users.me.id);
    });
});
