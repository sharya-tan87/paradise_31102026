const crypto = require('crypto');
const request = require('supertest');

// AppointmentRequest is stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'booking-status-test-secret-0123456789';

const app = require('../../app');
const { AppointmentRequest, Appointment, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const PERSONAL = {
    name: 'Somsri SECRET-NAME',
    email: 'secret.person@example.com',
    notes: 'SECRET-NOTE allergic to penicillin',
    ipAddress: '10.9.8.7',
    userAgent: 'SECRET-AGENT/1.0',
    emailSent: true,
    smsSent: false
};

let rows;
const resetData = () => {
    rows = [
        {
            ...PERSONAL, id: 1, requestId: 'REQ-2026-00003', phone: '0812345678', status: 'pending',
            preferredDate: '2026-12-20', preferredTime: '10:30', serviceType: 'Teeth Cleaning',
            created_at: new Date('2026-12-05T03:00:00.000Z'), appointmentId: null, appointment: null
        },
        {
            ...PERSONAL, id: 2, requestId: 'REQ-2026-00001', phone: '0899999999', status: 'confirmed',
            preferredDate: '2026-12-18', preferredTime: '14:00', serviceType: 'General Checkup',
            created_at: new Date('2026-12-01T03:00:00.000Z'), appointmentId: 'appt-1',
            appointment: {
                appointmentDate: '2026-12-18', startTime: '14:00:00', endTime: '15:00:00', status: 'confirmed', active: true,
                notes: 'SECRET-APPOINTMENT-NOTE', patientHN: 'HN-00042', dentistId: 'dentist-1'
            }
        },
        {
            ...PERSONAL, id: 3, requestId: 'REQ-2025-00002', phone: '095-123-4567', status: 'confirmed',
            preferredDate: '2025-12-18', preferredTime: '11:00', serviceType: 'Orthodontics',
            created_at: new Date('2025-12-01T03:00:00.000Z'), appointmentId: 'appt-2',
            appointment: { appointmentDate: '2025-12-18', startTime: '11:00:00', endTime: '12:00:00', status: 'scheduled', active: false }
        }
    ];
};

beforeEach(() => {
    resetData();
    jest.spyOn(AppointmentRequest, 'findOne').mockImplementation(async ({ where }) =>
        rows.find((row) => row.requestId === where.requestId) ?? null);
});
afterEach(() => jest.restoreAllMocks());

// The limiter keeps state for the whole file: give each test its own client address.
let addressCounter = 0;
const newAddress = () => {
    addressCounter += 1;
    return `192.0.2.${addressCounter}`;
};
const lookup = (body, ip = newAddress()) => request(app)
    .post('/api/appointments/request/status')
    .set('X-Forwarded-For', ip)
    .send(body);

const NOT_FOUND_BODY = {
    success: false,
    code: 'REQUEST_NOT_FOUND',
    message: 'No booking request matches this reference and phone number'
};

describe('POST /api/appointments/request/status', () => {
    it('is public and returns the status of a request without an appointment', async () => {
        const response = await lookup({ requestId: '  req-2026-00003 ', phone: '081-234-5678' });

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            data: {
                requestId: 'REQ-2026-00003',
                status: 'pending',
                preferredDate: '2026-12-20',
                preferredTime: '10:30',
                serviceType: 'Teeth Cleaning',
                createdAt: '2026-12-05T03:00:00.000Z',
                appointment: null
            }
        });

        const [[options]] = AppointmentRequest.findOne.mock.calls;
        expect(options.where).toEqual({ requestId: 'REQ-2026-00003' });
        // Defence in depth: personal columns are not even read.
        ['name', 'email', 'notes', 'ipAddress', 'userAgent'].forEach((column) => {
            expect(options.attributes).not.toContain(column);
        });
        expect(options.include).toEqual([expect.objectContaining({ model: Appointment, as: 'appointment', required: false })]);
        expect(options.include[0].attributes.sort()).toEqual(['active', 'appointmentDate', 'endTime', 'startTime', 'status']);
    });

    it('includes the linked active appointment', async () => {
        const response = await lookup({ requestId: 'REQ-2026-00001', phone: '089 999 9999' });
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ requestId: 'REQ-2026-00001', status: 'confirmed' });
        expect(response.body.data.appointment).toEqual({
            appointmentDate: '2026-12-18', startTime: '14:00:00', endTime: '15:00:00', status: 'confirmed'
        });
    });

    it('omits a linked appointment that is no longer active, and matches a stored phone with dashes', async () => {
        for (const phone of ['0951234567', '095-123-4567', '+66 95 123 4567']) {
            const response = await lookup({ requestId: 'REQ-2025-00002', phone });
            expect(response.status).toBe(200);
            expect(response.body.data.appointment).toBeNull();
        }
    });

    it('never returns personal fields', async () => {
        const responses = await Promise.all([
            lookup({ requestId: 'REQ-2026-00003', phone: '0812345678' }),
            lookup({ requestId: 'REQ-2026-00001', phone: '0899999999' })
        ]);
        for (const response of responses) {
            expect(response.status).toBe(200);
            expect(Object.keys(response.body.data).sort())
                .toEqual(['appointment', 'createdAt', 'preferredDate', 'preferredTime', 'requestId', 'serviceType', 'status']);
            const text = JSON.stringify(response.body);
            ['SECRET', 'secret.person', '10.9.8.7', '0812345678', '0899999999', 'HN-00042', 'dentist-1', 'appt-1', 'emailSent', 'smsSent', '"id"', 'phone']
                .forEach((fragment) => expect(text).not.toContain(fragment));
        }
    });

    it('answers an unknown reference and a wrong phone number with the same 404 REQUEST_NOT_FOUND', async () => {
        const unknown = await lookup({ requestId: 'REQ-2026-09999', phone: '0812345678' });
        const wrongPhone = await lookup({ requestId: 'REQ-2026-00003', phone: '0812345679' });
        const otherRequestsPhone = await lookup({ requestId: 'REQ-2026-00003', phone: '0899999999' });

        for (const response of [unknown, wrongPhone, otherRequestsPhone]) {
            expect(response.status).toBe(404);
            expect(response.body).toEqual(NOT_FOUND_BODY);
        }
    });

    it('validates the body (400)', async () => {
        const missing = await lookup({});
        expect(missing.status).toBe(400);
        expect(missing.body.code).toBe('VALIDATION_FAILED');
        expect(missing.body.details.map((detail) => detail.field).sort()).toEqual(['phone', 'requestId']);

        const malformed = await lookup({ requestId: "REQ-2026-00003' OR 1=1", phone: 'no digits' });
        expect(malformed.status).toBe(400);
        expect(malformed.body.details).toEqual(expect.arrayContaining([
            expect.objectContaining({ field: 'requestId', code: 'FIELD_TOO_LONG' }),
            expect.objectContaining({ field: 'requestId', code: 'FIELD_INVALID_FORMAT' }),
            expect.objectContaining({ field: 'phone', code: 'FIELD_INVALID_FORMAT' })
        ]));
        const badFormat = await lookup({ requestId: 'ABC-2026-00003', phone: '0812345678' });
        expect(badFormat.status).toBe(400);
        expect(badFormat.body.details).toEqual([expect.objectContaining({ field: 'requestId', code: 'FIELD_INVALID_FORMAT' })]);
        expect(AppointmentRequest.findOne).not.toHaveBeenCalled();
    });

    it('allows 10 lookups per address per 15 minutes, found or not (429 STATUS_RATE_LIMITED)', async () => {
        const ip = newAddress();
        for (let i = 0; i < 10; i += 1) {
            const response = await lookup(i % 2 === 0
                ? { requestId: 'REQ-2026-00003', phone: '0812345678' }
                : { requestId: `REQ-2026-0${1000 + i}`, phone: '0812345678' }, ip);
            expect([200, 404]).toContain(response.status);
        }
        const limited = await lookup({ requestId: 'REQ-2026-00003', phone: '0812345678' }, ip);
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual({
            success: false,
            code: 'STATUS_RATE_LIMITED',
            message: 'Too many status lookups from this device. Please try again later.'
        });

        const otherAddress = await lookup({ requestId: 'REQ-2026-00003', phone: '0812345678' });
        expect(otherAddress.status).toBe(200);
    });

    it('a database failure is a 500 without internal detail', async () => {
        AppointmentRequest.findOne.mockRejectedValue(new Error('secret-db-host:3306 exploded'));
        const response = await lookup({ requestId: 'REQ-2026-00003', phone: '0812345678' });
        expect(response.status).toBe(500);
        expect(response.body).toEqual({ success: false, code: 'LOAD_FAILED', message: 'Failed to load the booking request status' });
    });

    it('leaves the staff request routes authenticated', async () => {
        expect((await request(app).get('/api/appointments/REQ-2026-00003')).status).toBe(401);
        expect((await request(app).post('/api/appointments/requests').send({})).status).toBe(401);
    });
});
